import { Prisma } from "@prisma/client";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";

/** Recheck the active assignment under the same locks used by assignment mutations. */
export async function assertExpenseWriteScope(tx: Prisma.TransactionClient, input: {
  supervisorId: string; projectId: string; areaId: string; expenseDate: Date;
}) {
  const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
  if (input.expenseDate > today) throw new ResponseError("REPORT_DATE_IN_FUTURE");
  const locked = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`WITH actor_lock AS MATERIALIZED (
      SELECT pg_advisory_xact_lock(hashtextextended(${input.supervisorId}, 0))
    ), project_lock AS MATERIALIZED (
      SELECT p.id FROM projects p CROSS JOIN actor_lock WHERE p.id = ${input.projectId} FOR SHARE OF p
    ) SELECT a.id FROM areas a CROSS JOIN project_lock p
      WHERE a.id = ${input.areaId} AND a.project_id = p.id FOR UPDATE OF a`);
  if (!locked.length) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  // A separate statement gets a fresh snapshot after any lock wait/assignment mutation.
  const assignments = await tx.areaAssignment.findMany({ where: {
    supervisorId: input.supervisorId, startDate: { lte: today },
    OR: [{ endDate: null }, { endDate: { gte: today } }],
    area: { deletedAt: null, project: { deletedAt: null, status: "BERJALAN" } },
  }, take: 2, select: { areaId: true, startDate: true, endDate: true } });
  if (assignments.length > 1) throw new ResponseError("CONFLICT", "Terdapat penugasan aktif ganda.");
  const active = assignments[0];
  if (!active) {
    const preparing = await tx.areaAssignment.findFirst({ where: {
      supervisorId: input.supervisorId, areaId: input.areaId, startDate: { lte: today },
      OR: [{ endDate: null }, { endDate: { gte: today } }],
      area: { deletedAt: null, project: { deletedAt: null, status: "PERSIAPAN" } },
    }, select: { id: true } });
    if (preparing) throw new ResponseError("PROJECT_NOT_RUNNING");
    throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  }
  if (active.areaId !== input.areaId ||
    input.expenseDate < active.startDate ||
    (active.endDate && input.expenseDate > active.endDate)) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
}
