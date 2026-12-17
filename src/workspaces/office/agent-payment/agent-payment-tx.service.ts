import { PayeeType, StoragePurpose, StorageTargetType } from "@prisma/client";
import { parseDateOnlyUtc } from "../../../core/time/business-date.js";
import { PaginationHelper } from "../../../core/http/pagination.helper.js";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { StoredFileService } from "../../../shared/files/stored-file.service.js";
import {
  assertOwnerOnlyAccess,
  formatAgentPaymentItem,
  getPayeeNotFoundMessage,
  hashAgentPaymentRequest,
} from "./agent-payment.helper.js";
import { AgentPaymentRepository } from "./agent-payment.repository.js";
import { AgentPaymentTxRepository } from "./agent-payment-tx.repository.js";
import type {
  AgentPaymentMutationResult,
  CancelAgentPaymentDTO,
  CreateAgentPaymentDTO,
  ListAgentPaymentsQuery,
} from "./agent-payment.type.js";

function resolveIdempotentResult(
  existing: { requestHash: string; result: AgentPaymentMutationResult },
  requestHash: string,
): AgentPaymentMutationResult {
  if (existing.requestHash !== requestHash) {
    throw new ResponseError("IDEMPOTENCY_KEY_REUSED");
  }
  return existing.result;
}

export class AgentPaymentTxService {
  /** Mengambil riwayat cicilan berpaginasi untuk satu penerima kontrak (OWNER only). */
  static async listPayments(
    actor: AuthenticatedUser,
    agentId: string,
    query: ListAgentPaymentsQuery,
    payeeType: PayeeType = PayeeType.AGENT,
  ) {
    assertOwnerOnlyAccess(actor, payeeType);
    const agent = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));

    const { page, pageSize, skip, take } = PaginationHelper.getSkipTake(query.page, query.pageSize);
    const [rows, totalItems] = await AgentPaymentTxRepository.findPaymentsPaginated({
      contractId: agent.contractId,
      includeCancelled: query.includeCancelled,
      skip,
      take,
    });
    return {
      items: rows.map(formatAgentPaymentItem),
      meta: PaginationHelper.buildMeta(page, pageSize, totalItems),
    };
  }

  /** Mencatat cicilan baru dengan bukti wajib, idempotency, dan row-level lock kontrak (E2E-14). */
  static async createPayment(
    actor: AuthenticatedUser,
    agentId: string,
    dto: CreateAgentPaymentDTO,
    idempotencyKey: string,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentPaymentMutationResult> {
    assertOwnerOnlyAccess(actor, payeeType);
    const requestHash = hashAgentPaymentRequest(agentId, dto);
    const replay = await AgentPaymentTxRepository.findIdempotentPayment(actor.id, idempotencyKey);
    if (replay) return resolveIdempotentResult(replay, requestHash);

    const agent = await AgentPaymentRepository.findAgentDetailById(agentId, payeeType);
    if (!agent) throw new ResponseError("RESOURCE_NOT_FOUND", getPayeeNotFoundMessage(payeeType));

    await StoredFileService.assertAttachable({
      storedFileId: dto.proof.storedFileId,
      purpose: StoragePurpose.PAYMENT_PROOF,
      targetType: StorageTargetType.PAYEE,
      targetId: agentId,
      uploadedById: actor.id,
    });

    const outcome = await AgentPaymentTxRepository.createPaymentAtomic({
      agentId,
      amount: dto.amount,
      paidAt: parseDateOnlyUtc(dto.paidAt),
      note: dto.note ?? null,
      proofStoredFileId: dto.proof.storedFileId,
      actorId: actor.id,
      idempotencyKey,
      requestHash,
      payeeType,
    });
    return resolveIdempotentResult(outcome, requestHash);
  }

  /** Membatalkan cicilan beralasan tanpa hard-delete & menghitung ulang saldo kontrak (CR-06.1). */
  static async cancelPayment(
    actor: AuthenticatedUser,
    agentId: string,
    paymentId: string,
    dto: CancelAgentPaymentDTO,
    payeeType: PayeeType = PayeeType.AGENT,
  ): Promise<AgentPaymentMutationResult> {
    assertOwnerOnlyAccess(actor, payeeType);
    return AgentPaymentTxRepository.cancelPaymentAtomic({
      agentId,
      paymentId,
      actorId: actor.id,
      reason: dto.reason,
      payeeType,
    });
  }
}
