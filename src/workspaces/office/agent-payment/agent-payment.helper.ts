import { createHash } from "node:crypto";
import { PayeeType, Prisma, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import type { AgentContractStatus, AgentContractSummaryFields, AgentOwnerNoteItem, AgentPaymentItem, CreateAgentPaymentDTO } from "./agent-payment.type.js";

export const AGENT_PAYMENT_MESSAGES = {
  AGENTS_FETCHED: "Daftar pembayaran Agent berhasil diambil.",
  AGENT_FETCHED: "Detail Agent berhasil diambil.",
  AGENT_CREATED: "Data Agent dan kontrak berhasil ditambahkan.",
  AGENT_UPDATED: "Data Agent berhasil diperbarui.",
  PAYMENTS_FETCHED: "Riwayat cicilan Agent berhasil diambil.",
  PAYMENT_CREATED: "Pembayaran cicilan Agent berhasil dicatat.",
  PAYMENT_CANCELLED: "Transaksi pembayaran Agent berhasil dibatalkan.",
  NOTES_FETCHED: "Catatan pribadi Owner berhasil diambil.",
  NOTE_CREATED: "Catatan pribadi berhasil ditambahkan.",
  NOTE_UPDATED: "Catatan pribadi berhasil diperbarui.",
  NOTE_DELETED: "Catatan pribadi berhasil dihapus.",
} as const;

export const FREELANCER_PAYMENT_MESSAGES = {
  AGENTS_FETCHED: "Daftar pembayaran Freelance berhasil diambil.",
  AGENT_FETCHED: "Detail Freelance berhasil diambil.",
  AGENT_CREATED: "Data Freelance dan kontrak berhasil ditambahkan.",
  AGENT_UPDATED: "Data Freelance berhasil diperbarui.",
  PAYMENTS_FETCHED: "Riwayat cicilan Freelance berhasil diambil.",
  PAYMENT_CREATED: "Pembayaran cicilan Freelance berhasil dicatat.",
  PAYMENT_CANCELLED: "Transaksi pembayaran Freelance berhasil dibatalkan.",
  NOTES_FETCHED: "Catatan pribadi Owner berhasil diambil.",
  NOTE_CREATED: "Catatan pribadi berhasil ditambahkan.",
  NOTE_UPDATED: "Catatan pribadi berhasil diperbarui.",
  NOTE_DELETED: "Catatan pribadi berhasil dihapus.",
} as const;

export function getPaymentMessages(payeeType: PayeeType) {
  return payeeType === PayeeType.FREELANCE ? FREELANCER_PAYMENT_MESSAGES : AGENT_PAYMENT_MESSAGES;
}

export function getPayeeNotFoundMessage(payeeType: PayeeType): string {
  return payeeType === PayeeType.FREELANCE ? "Data Freelance tidak ditemukan." : "Data Agent tidak ditemukan.";
}

export const agentPaymentSelect = Prisma.validator<Prisma.AgentPaymentSelect>()({
  id: true,
  contractId: true,
  amount: true,
  paidAt: true,
  note: true,
  status: true,
  voidReason: true,
  voidedAt: true,
  voidedById: true,
  proofStoredFileId: true,
  proofFile: { select: { fileName: true, mimeType: true, sizeBytes: true } },
  createdById: true,
  createdAt: true,
  updatedAt: true,
  contract: { select: { payeeId: true } },
});

export type RawAgentPaymentRecord = Prisma.AgentPaymentGetPayload<{
  select: typeof agentPaymentSelect;
}>;

export function assertOwnerOnlyAccess(actor: AuthenticatedUser, payeeType: PayeeType = PayeeType.AGENT): void {
  if (actor.role !== Role.OWNER) {
    const label = payeeType === PayeeType.FREELANCE ? "Freelance" : "Agent";
    throw new ResponseError("FORBIDDEN", `Modul Pembayaran ${label} hanya dapat diakses oleh Owner.`);
  }
}

function computeContractStatus(contractAmount: bigint, totalPaid: bigint): AgentContractStatus {
  if (totalPaid <= 0n) return "UNPAID";
  if (totalPaid >= contractAmount) return "PAID";
  return "PARTIALLY_PAID";
}

export function buildContractSummaryFields(input: {
  contractId: string;
  contractAmount: bigint;
  totalPaid: bigint;
  activePaymentCount: number;
  totalPaymentCount: number;
}): AgentContractSummaryFields {
  const remaining = input.contractAmount > input.totalPaid ? input.contractAmount - input.totalPaid : 0n;
  return {
    contractId: input.contractId,
    contractAmount: input.contractAmount.toString(),
    totalPaid: input.totalPaid.toString(),
    remaining: remaining.toString(),
    contractStatus: computeContractStatus(input.contractAmount, input.totalPaid),
    activePaymentCount: input.activePaymentCount,
    totalPaymentCount: input.totalPaymentCount,
    isContractLocked: input.totalPaymentCount > 0,
  };
}

export function formatAgentPaymentItem(raw: RawAgentPaymentRecord): AgentPaymentItem {
  return {
    id: raw.id,
    agentId: raw.contract.payeeId,
    contractId: raw.contractId,
    amount: raw.amount.toString(),
    paidAt: raw.paidAt.toISOString().slice(0, 10),
    note: raw.note,
    status: raw.status,
    cancelReason: raw.voidReason,
    cancelledAt: raw.voidedAt ? raw.voidedAt.toISOString() : null,
    cancelledById: raw.voidedById,
    proofStoredFileId: raw.proofStoredFileId,
    proofFileName: raw.proofFile?.fileName ?? null,
    proofMimeType: raw.proofFile?.mimeType ?? null,
    proofSizeBytes: raw.proofFile?.sizeBytes ?? null,
    proofContentPath: `/files/${raw.proofStoredFileId}/content`,
    createdById: raw.createdById,
    createdAt: raw.createdAt.toISOString(),
    updatedAt: raw.updatedAt.toISOString(),
  };
}

export function formatAgentOwnerNote(row: {
  id: string;
  payeeId: string;
  ownerId: string;
  content: string;
  createdAt: Date;
  updatedAt: Date;
}): AgentOwnerNoteItem {
  return {
    id: row.id,
    agentId: row.payeeId,
    ownerId: row.ownerId,
    content: row.content,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function hashAgentPaymentRequest(agentId: string, dto: CreateAgentPaymentDTO): string {
  const canonical = JSON.stringify({
    agentId,
    amount: dto.amount.toString(),
    paidAt: dto.paidAt,
    note: dto.note ?? null,
    proofStoredFileId: dto.proof.storedFileId,
  });
  return createHash("sha256").update(canonical).digest("hex");
}
