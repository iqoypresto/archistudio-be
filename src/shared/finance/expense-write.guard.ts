import { Prisma } from "@prisma/client";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";

/** Recheck the active assignment under the same locks used by assignment mutations. */
export async function assertExpenseWriteScope(tx: Prisma.TransactionClient, input: {
  supervisorId: string; projectId: string; areaId: string; expenseDate: Date;
}) {
  await tx.$queryRaw(Prisma.sql`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${input.supervisorId}, 0))`);
  await tx.$queryRaw(Prisma.sql`SELECT id FROM projects WHERE id = ${input.projectId} FOR SHARE`);
  await tx.$queryRaw(Prisma.sql`SELECT id FROM areas WHERE id = ${input.areaId} FOR UPDATE`);
  const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
  if (input.expenseDate > today) throw new ResponseError("REPORT_DATE_IN_FUTURE");
  const assignments = await tx.areaAssignment.findMany({ where: {
    supervisorId: input.supervisorId, startDate: { lte: today },
    OR: [{ endDate: null }, { endDate: { gte: today } }],
    area: { deletedAt: null, project: { deletedAt: null, archivedAt: null, status: "BERJALAN" } },
  }, take: 2, select: { areaId: true, startDate: true, endDate: true, area: { select: { projectId: true } } } });
  if (assignments.length > 1) throw new ResponseError("CONFLICT", "Terdapat penugasan aktif ganda.");
  const active = assignments[0];
  if (!active || active.areaId !== input.areaId || active.area.projectId !== input.projectId ||
    input.expenseDate < active.startDate ||
    (active.endDate && input.expenseDate > active.endDate)) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
}
