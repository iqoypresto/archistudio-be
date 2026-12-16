import { PayeeType, Prisma } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { buildContractSummaryFields, getPayeeNotFoundMessage } from "./agent-payment.helper.js";
import { buildAgentOrderSql, buildPayeeContractCte, escapeLike, lockAgentContract, mapAgentSqlRow, type AgentGlobalSummarySqlRow, type AgentSqlRow } from "./agent-payment-sql.helper.js";
import type { AgentGlobalSummary, AgentListItem, ListAgentsQuery } from "./agent-payment.type.js";

export class AgentPaymentRepository {
  /** Mengambil daftar penerima kontrak berpaginasi + exact count + ringkasan global (tepat 3 query SQL). */
  static async findAgentsPaginated(params: {
    search?: string;
    status?: ListAgentsQuery["status"];
    sortBy: ListAgentsQuery["sortBy"];
    sortOrder: ListAgentsQuery["sortOrder"];
    skip: number;
    take: number;
    payeeType?: PayeeType;
  }): Promise<{ items: AgentListItem[]; totalItems: number; summary: AgentGlobalSummary }> {
    const baseCte = buildPayeeContractCte(params.payeeType ?? PayeeType.AGENT);
    const searchClause = params.search
      ? Prisma.sql`AND (a.name ILIKE ${escapeLike(params.search)} ESCAPE '\\' OR COALESCE(a.phone, '') ILIKE ${escapeLike(params.search)} ESCAPE '\\')`
      : Prisma.empty;
    const statusClause =
      params.status === "UNPAID"
        ? Prisma.sql`AND a.total_paid <= 0`
        : params.status === "PAID"
          ? Prisma.sql`AND a.total_paid >= a.contract_amount`
          : params.status === "PARTIALLY_PAID"
            ? Prisma.sql`AND a.total_paid > 0 AND a.total_paid < a.contract_amount`
            : Prisma.empty;
    const orderSql = buildAgentOrderSql(params.sortBy, params.sortOrder);

    const [rows, countRows, summaryRows] = await Promise.all([
      prisma.$queryRaw<AgentSqlRow[]>(Prisma.sql`
        WITH agents AS (${baseCte})
        SELECT * FROM agents a
        WHERE 1 = 1 ${searchClause} ${statusClause}
        ${orderSql}
        LIMIT ${params.take} OFFSET ${params.skip}
      `),
      prisma.$queryRaw<Array<{ total: number }>>(Prisma.sql`
        WITH agents AS (${baseCte})
        SELECT COUNT(*)::int AS total FROM agents a
        WHERE 1 = 1 ${searchClause} ${statusClause}
      `),
      prisma.$queryRaw<AgentGlobalSummarySqlRow[]>(Prisma.sql`
        WITH agents AS (${baseCte})
        SELECT
          COUNT(*)::int AS total_agents,
          COALESCE(SUM(a.contract_amount), 0)::text AS total_contract_amount,
          COALESCE(SUM(a.total_paid), 0)::text AS total_paid_amount,
          COALESCE(SUM(GREATEST(a.contract_amount - a.total_paid, 0)), 0)::text AS total_remaining_amount,
          COUNT(*) FILTER (WHERE a.total_paid <= 0)::int AS unpaid_count,
          COUNT(*) FILTER (WHERE a.total_paid > 0 AND a.total_paid < a.contract_amount)::int AS partially_paid_count,
          COUNT(*) FILTER (WHERE a.total_paid >= a.contract_amount)::int AS paid_count
        FROM agents a
      `),
    ]);

    const s = summaryRows[0];
    return {
      items: rows.map(mapAgentSqlRow),
      totalItems: Number(countRows[0]?.total ?? 0),
      summary: {
        totalAgents: Number(s?.total_agents ?? 0),
        totalContractAmount: s?.total_contract_amount ?? "0",
        totalPaidAmount: s?.total_paid_amount ?? "0",
        totalRemainingAmount: s?.total_remaining_amount ?? "0",
        unpaidCount: Number(s?.unpaid_count ?? 0),
        partiallyPaidCount: Number(s?.partially_paid_count ?? 0),
        paidCount: Number(s?.paid_count ?? 0),
      },
    };
  }

  static async findAgentDetailById(
    agentId: string,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentListItem | null> {
    const baseCte = buildPayeeContractCte(payeeType);
    const rows = await prisma.$queryRaw<AgentSqlRow[]>(Prisma.sql`
      WITH agents AS (${baseCte})
      SELECT * FROM agents a WHERE a.id = ${agentId} LIMIT 1
    `);
    return rows[0] ? mapAgentSqlRow(rows[0]) : null;
  }

  static async createAgentWithContract(input: {
    name: string;
    phone: string | null;
    contractAmount: bigint;
    createdById: string;
    payeeType?: PayeeType;
  }): Promise<AgentListItem> {
    const payeeType = input.payeeType ?? PayeeType.AGENT;
    const { payee, contract } = await prisma.$transaction(async (tx) => {
      const createdPayee = await tx.externalPayee.create({
        data: { type: payeeType, name: input.name, phone: input.phone },
      });
      const createdContract = await tx.agentContract.create({
        data: {
          payeeId: createdPayee.id,
          contractAmount: input.contractAmount,
          createdById: input.createdById,
        },
      });
      return { payee: createdPayee, contract: createdContract };
    });

    return {
      id: payee.id,
      name: payee.name,
      phone: payee.phone ?? null,
      latestPaidAt: null,
      createdAt: payee.createdAt.toISOString(),
      updatedAt: payee.updatedAt.toISOString(),
      ...buildContractSummaryFields({
        contractId: contract.id,
        contractAmount: contract.contractAmount,
        totalPaid: 0n,
        activePaymentCount: 0,
        totalPaymentCount: 0,
      }),
    };
  }

  /** Memperbarui profil/kontrak; mengunci nilai kontrak permanen setelah cicilan pertama (A3). */
  static async updateAgentWithLock(
    agentId: string,
    input: { name?: string; phone?: string | null; contractAmount?: bigint },
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentListItem> {
    await prisma.$transaction(async (tx) => {
      const contract = await lockAgentContract(tx, agentId, payeeType);
      if (input.contractAmount !== undefined && input.contractAmount !== BigInt(contract.contract_amount)) {
        const paymentCount = await tx.agentPayment.count({ where: { contractId: contract.id } });
        if (paymentCount > 0) throw new ResponseError("AGENT_CONTRACT_LOCKED");
        await tx.agentContract.update({
          where: { id: contract.id },
          data: { contractAmount: input.contractAmount },
        });
      }
      if (input.name !== undefined || input.phone !== undefined) {
        await tx.externalPayee.update({
          where: { id: agentId },
          data: {
            ...(input.name !== undefined && { name: input.name }),
            ...(input.phone !== undefined && { phone: input.phone }),
          },
        });
      }
    });

    const updated = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
    if (!updated) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));
    return updated;
  }
}
