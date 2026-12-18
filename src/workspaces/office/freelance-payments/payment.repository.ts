import { Prisma, StoredFileStatus, type PayeeType, type PaymentStatus } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import { payeeWithPaymentsSelect, paymentRecordSelect, type RawPayeeRecord, type RawPaymentRecord } from "./payment.helper.js";

export class PaymentRepository {
  /** Mengambil daftar penerima pembayaran global (tanpa relasi project) (US-17, BR-36). */
  static async findPeople(params: {
    type?: PayeeType;
    search?: string;
  }): Promise<RawPayeeRecord[]> {
    const where: Prisma.ExternalPayeeWhereInput = {
      ...(params.type && { type: params.type }),
      ...(params.search && {
        OR: [
          { name: { contains: params.search, mode: "insensitive" } },
          { phone: { contains: params.search, mode: "insensitive" } },
        ],
      }),
    };

    return prisma.externalPayee.findMany({
      where,
      select: payeeWithPaymentsSelect,
      orderBy: [{ name: "asc" }, { createdAt: "desc" }],
    });
  }

  /** Mencari satu penerima pembayaran berdasarkan ID. */
  static async findPersonById(personId: string): Promise<{ id: string; type: PayeeType } | null> {
    return prisma.externalPayee.findUnique({
      where: { id: personId },
      select: { id: true, type: true },
    });
  }

  /** Menambahkan penerima pembayaran Freelance/Agent baru (US-17, BR-36). */
  static async createPerson(data: {
    type: PayeeType;
    name: string;
    phone: string | null;
  }): Promise<RawPayeeRecord> {
    return prisma.externalPayee.create({
      data,
      select: payeeWithPaymentsSelect,
    });
  }

  /** Mengambil daftar catatan pembayaran untuk satu orang (US-17, BR-36). */
  static async findRecordsByPersonId(
    payeeId: string,
    status?: PaymentStatus,
  ): Promise<RawPaymentRecord[]> {
    return prisma.paymentRecord.findMany({
      where: {
        payeeId,
        ...(status && { status }),
      },
      select: paymentRecordSelect,
      orderBy: [{ recordDate: "desc" }, { createdAt: "desc" }],
    });
  }

  /** Mengambil satu catatan pembayaran berdasarkan ID beserta jenis penerima. */
  static async findRecordById(
    id: string,
  ): Promise<(RawPaymentRecord & { payee?: { type: PayeeType } }) | null> {
    return prisma.paymentRecord.findUnique({
      where: { id },
      select: {
        ...paymentRecordSelect,
        payee: { select: { type: true } },
      },
    });
  }

  /** Membuat catatan pembayaran baru untuk penerima tertentu (US-17, BR-36). */
  static async createRecord(data: {
    payeeId: string;
    status: PaymentStatus;
    amount: number;
    recordDate: Date;
    dueDate: Date | null;
    proofStoredFileId: string | null;
    createdById: string;
  }): Promise<RawPaymentRecord> {
    return prisma.paymentRecord.create({
      data,
      select: paymentRecordSelect,
    });
  }

  static async findIdempotentRecord(actorId: string, key: string) {
    const rows = await prisma.$queryRaw<Array<{ requestHash: string; paymentRecordId: string }>>(
      Prisma.sql`
        SELECT "request_hash" AS "requestHash", "payment_record_id" AS "paymentRecordId"
        FROM "payment_idempotency_records"
        WHERE "actor_id" = ${actorId} AND "idempotency_key" = ${key}
      `,
    );
    const row = rows[0];
    if (!row) return null;
    const record = await PaymentRepository.findRecordById(row.paymentRecordId);
    return record ? { requestHash: row.requestHash.trim(), record } : null;
  }

  static async createRecordIdempotently(
    data: Prisma.PaymentRecordUncheckedCreateInput,
    actorId: string,
    key: string,
    requestHash: string,
  ) {
    try {
      const record = await prisma.$transaction(async (tx) => {
        const created = await tx.paymentRecord.create({ data, select: paymentRecordSelect });
        await tx.$executeRaw(Prisma.sql`
          INSERT INTO "payment_idempotency_records"
            ("actor_id", "idempotency_key", "request_hash", "payment_record_id")
          VALUES (${actorId}, ${key}, ${requestHash}, ${created.id})
        `);
        return created;
      });
      return { requestHash, record };
    } catch (error) {
      try {
        const existing = await PaymentRepository.findIdempotentRecord(actorId, key);
        if (existing) return existing;
      } catch {
        // Preserve the original transaction error if the idempotency table is unavailable.
      }
      throw error;
    }
  }

  /** Memperbarui catatan pembayaran yang ada dan menandai bukti lama DELETE_PENDING secara atomik (US-17, BR-36). */
  static async updateRecord(
    id: string,
    data: Prisma.PaymentRecordUpdateInput,
    staleProofId?: string,
  ): Promise<RawPaymentRecord> {
    if (!staleProofId) {
      return prisma.paymentRecord.update({
        where: { id },
        data,
        select: paymentRecordSelect,
      });
    }
    return prisma.$transaction(async (tx) => {
      const updated = await tx.paymentRecord.update({
        where: { id },
        data,
        select: paymentRecordSelect,
      });
      await tx.storedFile.updateMany({
        where: { id: staleProofId, status: StoredFileStatus.READY },
        data: { status: StoredFileStatus.DELETE_PENDING },
      });
      return updated;
    });
  }
}
