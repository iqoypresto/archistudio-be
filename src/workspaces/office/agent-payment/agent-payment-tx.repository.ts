import { AgentPaymentEntryStatus, PayeeType, Prisma } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { agentPaymentSelect, buildContractSummaryFields, formatAgentPaymentItem, type RawAgentPaymentRecord } from "./agent-payment.helper.js";
import { lockAgentContract, queryContractStats } from "./agent-payment-sql.helper.js";
import type { AgentContractSummaryFields, AgentPaymentMutationResult } from "./agent-payment.type.js";

export class AgentPaymentTxRepository {
  static async findPaymentsPaginated(params: {
    contractId: string;
    includeCancelled: boolean;
    skip: number;
    take: number;
  }): Promise<readonly [RawAgentPaymentRecord[], number]> {
    const where: Prisma.AgentPaymentWhereInput = {
      contractId: params.contractId,
      ...(params.includeCancelled ? {} : { status: AgentPaymentEntryStatus.ACTIVE }),
    };
    const [rows, totalItems] = await Promise.all([
      prisma.agentPayment.findMany({
        where,
        skip: params.skip,
        take: params.take,
        orderBy: [{ paidAt: "desc" }, { id: "desc" }],
        select: agentPaymentSelect,
      }),
      prisma.agentPayment.count({ where }),
    ]);
    return [rows, totalItems];
  }

  static async findIdempotentPayment(
    actorId: string,
    key: string,
  ): Promise<{ requestHash: string; result: AgentPaymentMutationResult } | null> {
    const record = await prisma.agentPaymentIdempotencyRecord.findUnique({
      where: { actorId_idempotencyKey: { actorId, idempotencyKey: key } },
      select: {
        requestHash: true,
        agentPayment: { select: agentPaymentSelect },
      },
    });
    if (!record) return null;

    const contractRow = await prisma.agentContract.findUnique({
      where: { id: record.agentPayment.contractId },
      select: { id: true, contractAmount: true },
    });
    if (!contractRow) return null;

    const stats = await queryContractStats(prisma, contractRow.id);
    return {
      requestHash: record.requestHash.trim(),
      result: {
        payment: formatAgentPaymentItem(record.agentPayment),
        contract: buildContractSummaryFields({
          contractId: contractRow.id,
          contractAmount: contractRow.contractAmount,
          totalPaid: BigInt(stats.total_paid),
          activePaymentCount: Number(stats.active_count),
          totalPaymentCount: Number(stats.total_count),
        }),
      },
    };
  }

  /** Mencatat cicilan kontrak secara atomik dengan row-level lock kontrak & idempotency. */
  static async createPaymentAtomic(input: {
    agentId: string;
    amount: bigint;
    paidAt: Date;
    note: string | null;
    proofStoredFileId: string;
    actorId: string;
    idempotencyKey: string;
    requestHash: string;
    payeeType?: PayeeType;
  }): Promise<{ requestHash: string; result: AgentPaymentMutationResult }> {
    try {
      const result = await prisma.$transaction(async (tx) => {
        const contract = await lockAgentContract(tx, input.agentId, input.payeeType ?? PayeeType.AGENT);
        const stats = await queryContractStats(tx, contract.id);
        const contractAmount = BigInt(contract.contract_amount);
        const nextTotalPaid = BigInt(stats.total_paid) + input.amount;
        if (nextTotalPaid > contractAmount) {
          throw new ResponseError("CONTRACT_AMOUNT_EXCEEDED");
        }

        const created = await tx.agentPayment.create({
          data: {
            contractId: contract.id,
            amount: input.amount,
            paidAt: input.paidAt,
            note: input.note,
            proofStoredFileId: input.proofStoredFileId,
            createdById: input.actorId,
          },
          select: agentPaymentSelect,
        });

        await tx.agentPaymentIdempotencyRecord.create({
          data: {
            actorId: input.actorId,
            idempotencyKey: input.idempotencyKey,
            requestHash: input.requestHash,
            agentPaymentId: created.id,
          },
        });

        const contractSummary: AgentContractSummaryFields = buildContractSummaryFields({
          contractId: contract.id,
          contractAmount,
          totalPaid: nextTotalPaid,
          activePaymentCount: Number(stats.active_count) + 1,
          totalPaymentCount: Number(stats.total_count) + 1,
        });
        return { payment: formatAgentPaymentItem(created), contract: contractSummary };
      });
      return { requestHash: input.requestHash, result };
    } catch (error) {
      try {
        const existing = await AgentPaymentTxRepository.findIdempotentPayment(
          input.actorId,
          input.idempotencyKey,
        );
        if (existing) return existing;
      } catch {
        // Preserve the original transaction error if idempotency lookup fails.
      }
      throw error;
    }
  }

  /** Membatalkan cicilan kontrak secara atomik tanpa hard-delete & menghitung ulang sisa (CR-06.1). */
  static async cancelPaymentAtomic(input: {
    agentId: string;
    paymentId: string;
    actorId: string;
    reason: string;
    now?: Date;
    payeeType?: PayeeType;
  }): Promise<AgentPaymentMutationResult> {
    const cancelledAt = input.now ?? new Date();
    return prisma.$transaction(async (tx) => {
      const contract = await lockAgentContract(tx, input.agentId, input.payeeType ?? PayeeType.AGENT);
      const existing = await tx.agentPayment.findFirst({
        where: { id: input.paymentId, contractId: contract.id },
        select: { id: true, status: true },
      });
      if (!existing) throw new ResponseError("RESOURCE_NOT_FOUND", "Transaksi pembayaran tidak ditemukan.");
      if (existing.status === AgentPaymentEntryStatus.CANCELLED) {
        throw new ResponseError("AGENT_PAYMENT_ALREADY_CANCELLED");
      }

      const updated = await tx.agentPayment.update({
        where: { id: existing.id },
        data: {
          status: AgentPaymentEntryStatus.CANCELLED,
          voidReason: input.reason,
          voidedAt: cancelledAt,
          voidedById: input.actorId,
        },
        select: agentPaymentSelect,
      });

      const stats = await queryContractStats(tx, contract.id);
      return {
        payment: formatAgentPaymentItem(updated),
        contract: buildContractSummaryFields({
          contractId: contract.id,
          contractAmount: BigInt(contract.contract_amount),
          totalPaid: BigInt(stats.total_paid),
          activePaymentCount: Number(stats.active_count),
          totalPaymentCount: Number(stats.total_count),
        }),
      };
    });
  }
}
