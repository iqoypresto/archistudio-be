import { PayeeType, Prisma } from "@prisma/client";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { buildContractSummaryFields, getPayeeNotFoundMessage } from "./agent-payment.helper.js";
import type { AgentListItem, ListAgentsQuery } from "./agent-payment.type.js";

export interface AgentSqlRow {
  id: string;
  name: string;
  phone: string | null;
  created_at: Date;
  updated_at: Date;
  contract_id: string;
  contract_amount: bigint;
  total_paid: bigint;
  active_payment_count: number;
  total_payment_count: number;
  latest_paid_at: Date | null;
}

export interface AgentGlobalSummarySqlRow {
  total_agents: number;
  total_contract_amount: string;
  total_paid_amount: string;
  total_remaining_amount: string;
  unpaid_count: number;
  partially_paid_count: number;
  paid_count: number;
}

export interface LockedContractRow {
  id: string;
  contract_amount: bigint;
}

export interface PaidStatsRow {
  total_paid: bigint;
  active_count: number;
  total_count: number;
}

export function escapeLike(value: string): string {
  return `%${value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_")}%`;
}

export function mapAgentSqlRow(row: AgentSqlRow): AgentListItem {
  const summary = buildContractSummaryFields({
    contractId: row.contract_id,
    contractAmount: BigInt(row.contract_amount),
    totalPaid: BigInt(row.total_paid),
    activePaymentCount: Number(row.active_payment_count),
    totalPaymentCount: Number(row.total_payment_count),
  });
  return {
    id: row.id,
    name: row.name,
    phone: row.phone ?? null,
    latestPaidAt: row.latest_paid_at ? row.latest_paid_at.toISOString().slice(0, 10) : null,
    createdAt: row.created_at.toISOString(),
    updatedAt: row.updated_at.toISOString(),
    ...summary,
  };
}

export function buildAgentOrderSql(sortBy: ListAgentsQuery["sortBy"], sortOrder: ListAgentsQuery["sortOrder"]) {
  if (sortBy === "name") {
    return sortOrder === "asc"
      ? Prisma.sql`ORDER BY LOWER(a.name) ASC, a.id DESC`
      : Prisma.sql`ORDER BY LOWER(a.name) DESC, a.id DESC`;
  }
  if (sortBy === "remaining") {
    return sortOrder === "asc"
      ? Prisma.sql`ORDER BY GREATEST(a.contract_amount - a.total_paid, 0) ASC, a.id DESC`
      : Prisma.sql`ORDER BY GREATEST(a.contract_amount - a.total_paid, 0) DESC, a.id DESC`;
  }
  return sortOrder === "asc"
    ? Prisma.sql`ORDER BY a.created_at ASC, a.id DESC`
    : Prisma.sql`ORDER BY a.created_at DESC, a.id DESC`;
}

export function buildPayeeContractCte(payeeType: PayeeType): Prisma.Sql {
  return Prisma.sql`
    SELECT
      ep.id,
      ep.name,
      ep.phone,
      ep.created_at,
      ep.updated_at,
      ac.id AS contract_id,
      ac.contract_amount,
      COALESCE(SUM(ap.amount) FILTER (WHERE ap.status = 'ACTIVE'), 0)::bigint AS total_paid,
      COUNT(ap.id) FILTER (WHERE ap.status = 'ACTIVE')::int AS active_payment_count,
      COUNT(ap.id)::int AS total_payment_count,
      MAX(ap.paid_at) FILTER (WHERE ap.status = 'ACTIVE') AS latest_paid_at
    FROM external_payees ep
    JOIN agent_contracts ac ON ac.payee_id = ep.id
    LEFT JOIN agent_payments ap ON ap.contract_id = ac.id
    WHERE ep.type = ${payeeType}::"PayeeType"
    GROUP BY ep.id, ep.name, ep.phone, ep.created_at, ep.updated_at, ac.id, ac.contract_amount
  `;
}

export const AGENT_BASE_CTE = buildPayeeContractCte(PayeeType.AGENT);

export async function lockAgentContract(
  tx: Prisma.TransactionClient,
  payeeId: string,
  payeeType: PayeeType = PayeeType.AGENT,
): Promise<LockedContractRow> {
  const rows = await tx.$queryRaw<LockedContractRow[]>(Prisma.sql`
    SELECT ac.id, ac.contract_amount
    FROM agent_contracts ac
    JOIN external_payees ep ON ep.id = ac.payee_id
    WHERE ac.payee_id = ${payeeId} AND ep.type = ${payeeType}::"PayeeType"
    FOR UPDATE OF ac
  `);
  const contract = rows[0];
  if (!contract) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));
  return contract;
}

export async function queryContractStats(
  client: Pick<Prisma.TransactionClient, "$queryRaw">,
  contractId: string,
): Promise<PaidStatsRow> {
  const rows = await client.$queryRaw<PaidStatsRow[]>(Prisma.sql`
    SELECT
      COALESCE(SUM(amount) FILTER (WHERE status = 'ACTIVE'), 0)::bigint AS total_paid,
      COUNT(*) FILTER (WHERE status = 'ACTIVE')::int AS active_count,
      COUNT(*)::int AS total_count
    FROM agent_payments
    WHERE contract_id = ${contractId}
  `);
  return rows[0] ?? { total_paid: 0n, active_count: 0, total_count: 0 };
}
