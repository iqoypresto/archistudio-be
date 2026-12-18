import { createHash } from "node:crypto";
import { parseDateOnlyUtc } from "../../../core/time/business-date.js";
import { PayeeType, StoragePurpose, StorageTargetType } from "@prisma/client";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { logger } from "../../../core/config/logger.config.js";
import { StoredFileService } from "../../../shared/files/stored-file.service.js";
import { DriveStorageCleanupService } from "../../../shared/uploads/drive-storage-cleanup.service.js";
import { assertOwnerPaymentAccess, formatPayeeItem, formatPaymentRecord, type RawPaymentRecord } from "./payment.helper.js";
import { PaymentRepository } from "./payment.repository.js";
import type { CreatePayeeDTO, CreatePaymentRecordDTO, GetPaymentPeopleQuery, GetPaymentRecordsQuery, PaymentPayeeItem, PaymentRecordItem, UpdatePaymentRecordDTO } from "./payment.type.js";

const USER_CLEANUP_TIMEOUT_MS = 5_000;

async function hydrateSingleRecord(record: RawPaymentRecord): Promise<PaymentRecordItem> {
  return formatPaymentRecord(record);
}

export class PaymentService {
  /** Mengambil daftar penerima pembayaran global Freelance/Agent (US-17, BR-36). */
  static async getPeople(
    actor: AuthenticatedUser,
    query: GetPaymentPeopleQuery,
  ): Promise<PaymentPayeeItem[]> {
    assertOwnerPaymentAccess(actor);
    const people = await PaymentRepository.findPeople({
      type: query.type,
      search: query.search,
    });
    return people.map((item) => formatPayeeItem(item));
  }

  /** Menambahkan orang Freelance baru tanpa relasi project (US-17, BR-36). */
  static async createPerson(
    actor: AuthenticatedUser,
    dto: CreatePayeeDTO,
  ): Promise<PaymentPayeeItem> {
    assertOwnerPaymentAccess(actor);
    if (dto.type === PayeeType.AGENT) {
      throw new ResponseError(
        "VALIDATION_ERROR",
        "Gunakan modul Pembayaran Agent (/office/hr/agents) untuk mengelola kontrak Agent.",
      );
    }
    const created = await PaymentRepository.createPerson({
      type: dto.type,
      name: dto.name,
      phone: dto.phone ?? null,
    });
    return formatPayeeItem(created);
  }

  /** Mengambil daftar catatan pembayaran per orang beserta path konten bukti privat (US-17, BR-36). */
  static async getRecordsByPerson(
    actor: AuthenticatedUser,
    personId: string,
    query: GetPaymentRecordsQuery,
  ): Promise<PaymentRecordItem[]> {
    assertOwnerPaymentAccess(actor);
    const person = await PaymentRepository.findPersonById(personId);
    if (!person) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Data penerima pembayaran tidak ditemukan.");
    }
    if (person.type === PayeeType.AGENT) {
      throw new ResponseError(
        "VALIDATION_ERROR",
        "Pembayaran Agent dikelola melalui modul Pembayaran Agent (/office/hr/agents).",
      );
    }

    const records = await PaymentRepository.findRecordsByPersonId(personId, query.status);
    return records.map(formatPaymentRecord);
  }

  /** Menambahkan catatan pembayaran baru untuk penerima terpilih (US-17, AC-17.1, BR-36). */
  static async createRecord(
    actor: AuthenticatedUser,
    personId: string,
    dto: CreatePaymentRecordDTO,
    idempotencyKey: string,
  ): Promise<PaymentRecordItem> {
    assertOwnerPaymentAccess(actor);
    const requestHash = hashPaymentRequest(personId, dto);
    const existing = await PaymentRepository.findIdempotentRecord(actor.id, idempotencyKey);
    if (existing) return resolveIdempotentResult(existing, requestHash);
    const person = await PaymentRepository.findPersonById(personId);
    if (!person) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Data penerima pembayaran tidak ditemukan.");
    }
    if (person.type === PayeeType.AGENT) {
      throw new ResponseError(
        "VALIDATION_ERROR",
        "Pembayaran Agent dikelola melalui modul Pembayaran Agent (/office/hr/agents).",
      );
    }
    if (dto.proof) await StoredFileService.assertAttachable({
      storedFileId: dto.proof.storedFileId, purpose: StoragePurpose.PAYMENT_PROOF,
      targetType: StorageTargetType.PAYEE, targetId: personId, uploadedById: actor.id,
    });

    const result = await PaymentRepository.createRecordIdempotently({
      payeeId: personId,
      status: dto.status,
      amount: dto.amount,
      recordDate: parseDateOnlyUtc(dto.recordDate),
      dueDate: dto.dueDate ? parseDateOnlyUtc(dto.dueDate) : null,
      proofStoredFileId: dto.proof?.storedFileId ?? null,
      createdById: actor.id,
    }, actor.id, idempotencyKey, requestHash);
    return resolveIdempotentResult(result, requestHash);
  }

  /** Memperbarui catatan pembayaran yang ada (status, nominal, tanggal, bukti) (US-17, BR-36). */
  static async updateRecord(
    actor: AuthenticatedUser,
    recordId: string,
    dto: UpdatePaymentRecordDTO,
  ): Promise<PaymentRecordItem> {
    assertOwnerPaymentAccess(actor);
    const existing = await PaymentRepository.findRecordById(recordId);
    if (!existing) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Catatan pembayaran tidak ditemukan.");
    }
    if (existing.payee?.type === PayeeType.AGENT) {
      throw new ResponseError(
        "VALIDATION_ERROR",
        "Pembayaran Agent dikelola melalui modul Pembayaran Agent (/office/hr/agents).",
      );
    }
    if (dto.proof?.storedFileId && dto.proof.storedFileId !== existing.proofStoredFileId) {
      await StoredFileService.assertAttachable({
        storedFileId: dto.proof.storedFileId, purpose: StoragePurpose.PAYMENT_PROOF,
        targetType: StorageTargetType.PAYEE, targetId: existing.payeeId, uploadedById: actor.id,
      });
    }

    const staleProofId = dto.proof !== undefined && existing.proofStoredFileId &&
      existing.proofStoredFileId !== (dto.proof?.storedFileId ?? null)
      ? existing.proofStoredFileId
      : undefined;

    const updated = await PaymentRepository.updateRecord(recordId, {
      ...(dto.status && { status: dto.status }),
      ...(dto.amount !== undefined && { amount: dto.amount }),
      ...(dto.recordDate && { recordDate: parseDateOnlyUtc(dto.recordDate) }),
      ...(dto.dueDate !== undefined && {
        dueDate: dto.dueDate ? parseDateOnlyUtc(dto.dueDate) : null,
      }),
      ...(dto.proof !== undefined && {
        proofStoredFileId: dto.proof?.storedFileId ?? null,
      }),
    }, ...(staleProofId ? [staleProofId] : []));
    if (staleProofId) {
      try {
        await DriveStorageCleanupService.cleanupStoredFile(staleProofId, {
          timeoutMs: USER_CLEANUP_TIMEOUT_MS,
        });
      } catch (error) {
        logger.warn("Payment proof Drive cleanup is pending", { storedFileId: staleProofId, error });
      }
    }
    return hydrateSingleRecord(updated);
  }
}

function hashPaymentRequest(personId: string, dto: CreatePaymentRecordDTO): string {
  const canonical = JSON.stringify({
    personId,
    status: dto.status,
    amount: dto.amount,
    recordDate: dto.recordDate,
    dueDate: dto.dueDate ?? null,
    proofStoredFileId: dto.proof?.storedFileId ?? null,
  });
  return createHash("sha256").update(canonical).digest("hex");
}

function resolveIdempotentResult(
  result: { requestHash: string; record: RawPaymentRecord },
  requestHash: string,
): Promise<PaymentRecordItem> {
  if (result.requestHash !== requestHash) {
    throw new ResponseError("IDEMPOTENCY_KEY_REUSED");
  }
  return hydrateSingleRecord(result.record);
}
