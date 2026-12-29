import { Prisma, type SiteManagerReportType } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";

export interface ManagerReportContext {
  authorId: string; areaId: string; type: SiteManagerReportType;
  weekStart: Date | null; eventDate: Date | null;
}

export async function assertManagerWrite(tx: Prisma.TransactionClient, input: ManagerReportContext, lock = false) {
  const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
  const target = input.type === "WEEKLY" && input.weekStart
    ? parseDateOnlyUtc(addDaysToDateString(input.weekStart.toISOString().slice(0, 10), 5)) : input.eventDate;
  if (!target) throw new ResponseError("VALIDATION_ERROR");
  if (input.type === "WEEKLY") {
    const monday = addDaysToDateString(toBusinessDateString(new Date()), -((today.getUTCDay() + 6) % 7));
    if (input.weekStart!.getUTCDay() !== 1 || input.weekStart! > parseDateOnlyUtc(monday)) throw new ResponseError("INVALID_WEEK_START");
  } else if (target > today) throw new ResponseError("REPORT_DATE_IN_FUTURE");
  if (lock) {
    await tx.$queryRaw(Prisma.sql`SELECT 1 FROM pg_advisory_xact_lock(hashtextextended(${input.authorId}, 0))`);
    const actor = await tx.user.findFirst({ where: { id: input.authorId, role: "SITE_MANAGER", isActive: true, deletedAt: null }, select: { id: true } });
    if (!actor) throw new ResponseError("ACCOUNT_INACTIVE");
    await tx.$queryRaw(Prisma.sql`SELECT p.id FROM projects p JOIN areas a ON a.project_id=p.id WHERE a.id=${input.areaId} FOR SHARE OF p`);
    await tx.$queryRaw(Prisma.sql`SELECT id FROM areas WHERE id=${input.areaId} FOR UPDATE`);
  }
  const active = input.type === "URGENT" ? { startDate: { lte: today }, OR: [{ endDate: null }, { endDate: { gte: today } }] } : {};
  const select = { startDate: true, endDate: true, area: { select: { id: true, code: true, name: true, project: {
    select: { id: true, code: true, name: true, status: true, startDate: true, operationalStartDate: true, endDate: true, completedAt: true },
  } } } } as const;
  const baseWhere = { areaId: input.areaId, siteManagerId: input.authorId, area: { deletedAt: null, project: { deletedAt: null } } };
  const assignment = await tx.siteManagerAssignment.findFirst({
    where: { ...baseWhere, AND: [active, { startDate: { lte: target }, OR: [{ endDate: null }, { endDate: { gte: target } }] }] },
    select,
  });
  const scopeAssignment = assignment ?? await tx.siteManagerAssignment.findFirst({
    where: { ...baseWhere, ...active },
    select,
  });
  if (!scopeAssignment) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  const project = scopeAssignment.area.project;
  if (project.status === "PERSIAPAN") throw new ResponseError("PROJECT_NOT_RUNNING");
  if (input.type === "URGENT" && project.status === "SELESAI") throw new ResponseError("PROJECT_ALREADY_COMPLETED");
  const effectiveStart = project.operationalStartDate ?? project.startDate;
  const completedFloor = new Date(target.toISOString().slice(0, 10) + "T00:00:00+07:00");
  if (target < effectiveStart || (project.endDate && target > project.endDate) || (project.completedAt && project.completedAt < completedFloor)) {
    throw new ResponseError("REPORT_DATE_OUTSIDE_PROJECT");
  }
  if (!assignment) throw new ResponseError("ASSIGNMENT_ENDED");
  return { id: assignment.area.id, code: assignment.area.code, name: assignment.area.name,
    project: { id: project.id, code: project.code, name: project.name } };
}

export class SiteManagerWriteRepository {
  static context(input: ManagerReportContext) { return prisma.$transaction(tx => assertManagerWrite(tx, input)); }
  static existingWeekly(areaId: string, weekStart: Date) {
    return prisma.siteManagerReport.findFirst({ where: { areaId, type: "WEEKLY", routineWeekStart: weekStart }, select: { id: true } });
  }
}
