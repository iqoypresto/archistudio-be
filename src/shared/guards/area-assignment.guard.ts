import { Prisma } from "@prisma/client";
import { ResponseError } from "../../core/errors/response-error.util.js";

/** BR-43: lock supervisor before reading overlap, with consistent area locking by callers. */
export async function assertSupervisorAvailable(tx: Prisma.TransactionClient, supervisorId: string, start: Date, excludeAreaId?: string) {
  await tx.$queryRaw(Prisma.sql`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${supervisorId}, 0))`);
  const conflict = await tx.areaAssignment.findFirst({ where: {
    supervisorId, ...(excludeAreaId ? { areaId: { not: excludeAreaId } } : {}),
    OR: [{ endDate: null }, { endDate: { gte: start } }],
  }, select: { id: true } });
  if (conflict) throw new ResponseError("CONFLICT", "Supervisor hanya dapat memegang satu area aktif.");
}

export async function lockAreaAssignment(tx: Prisma.TransactionClient, areaId: string, expectedId?: string) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM areas WHERE id = ${areaId} FOR UPDATE`);
  const current = await tx.areaAssignment.findFirst({ where: { areaId, endDate: null }, select: { id: true } });
  if (current?.id !== expectedId) throw new ResponseError("CONFLICT", "Penugasan area telah berubah. Muat ulang data.");
}
