import { Prisma, ReportStatus, Role } from "@prisma/client";
import { toBusinessDateString, parseDateOnlyUtc } from "../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { mapReportDetail, toIsoDateOnly } from "./report.helper.js";
import type { ReportMutationData, ReportDetailRecord } from "./report.prisma.js";
import type { DailyReportDetail, ListReportsQuery, SubmitNewBody } from "./report.type.js";

function escapeLikeSearchTerm(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}
/** Memastikan supervisor bertugas pada area dan tanggal target (BR-03, BR-10). */
export function assertAssignmentOnDate(
  assignments: { supervisorId: string; startDate: Date; endDate: Date | null }[],
  supervisorId: string,
  targetDate: string,
) {
  const own = assignments.filter((a) => a.supervisorId === supervisorId);
  if (own.length === 0) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  const matched = own.find((a) => {
    const start = toIsoDateOnly(a.startDate);
    const end = a.endDate ? toIsoDateOnly(a.endDate) : null;
    return targetDate >= start && (!end || targetDate <= end);
  });
  if (!matched) throw new ResponseError("ASSIGNMENT_ENDED");
  return matched;
}

export function extractMutationFields(body: SubmitNewBody): ReportMutationData {
  return {
    reportType: body.reportType,
    progressText: body.progressText,
    obstaclesText: body.obstaclesText,
    tomorrowPlanText: body.tomorrowPlanText,
    weather: body.weather,
    workerCount: body.workerCount,
    noWorkReason: body.noWorkReason,
    locationText: body.locationText,
  };
}

export function buildReportsWhere(
  query: ListReportsQuery,
  user: AuthenticatedUser,
): Prisma.DailyReportWhereInput {
  const andConditions: Prisma.DailyReportWhereInput[] = [];
  const baseAreaFilter: Prisma.AreaWhereInput = {
    deletedAt: null,
    projectId: query.projectId,
    project: { deletedAt: null },
  };

  if (user.role === Role.SUPERVISOR) {
    baseAreaFilter.assignments = { some: { supervisorId: user.id } };
  } else if (user.role === Role.SITE_MANAGER) {
    baseAreaFilter.siteManagerAssignments = { some: { siteManagerId: user.id, startDate: { lte: parseDateOnlyUtc(toBusinessDateString(new Date())) }, OR: [{ endDate: null }, { endDate: { gte: parseDateOnlyUtc(toBusinessDateString(new Date())) } }] } };
  }

  const where: Prisma.DailyReportWhereInput = {
    area: baseAreaFilter,
    areaId: query.areaId,
    supervisorId: user.role === Role.SUPERVISOR ? user.id : query.supervisorId,
    status: ReportStatus.SUBMITTED,
    reportType: query.reportType,
    isLate: query.isLate,
  };
  if (query.reportDate) {
    where.reportDate = parseDateOnlyUtc(query.reportDate);
  } else if (query.dateFrom || query.dateTo) {
    where.reportDate = {
      gte: query.dateFrom ? parseDateOnlyUtc(query.dateFrom) : undefined,
      lte: query.dateTo ? parseDateOnlyUtc(query.dateTo) : undefined,
    };
  }
  if (query.search) {
    const searchTerm = escapeLikeSearchTerm(query.search);
    andConditions.push({
      OR: [
        { reportNumber: { contains: searchTerm, mode: "insensitive" } },
        { progressText: { contains: searchTerm, mode: "insensitive" } },
        { noWorkReason: { contains: searchTerm, mode: "insensitive" } },
        { area: { name: { contains: searchTerm, mode: "insensitive" } } },
        { area: { code: { contains: searchTerm, mode: "insensitive" } } },
        { area: { project: { name: { contains: searchTerm, mode: "insensitive" } } } },
        { area: { project: { code: { contains: searchTerm, mode: "insensitive" } } } },
        { supervisor: { name: { contains: searchTerm, mode: "insensitive" } } },
      ],
    });
  }
  if (andConditions.length > 0) {
    where.AND = andConditions;
  }
  return where;
}

export async function hydrateReportDetail(
  record: ReportDetailRecord,
): Promise<DailyReportDetail> {
  return mapReportDetail(record);
}

export function assertCanReadReport(
  record: ReportDetailRecord,
  user: AuthenticatedUser,
): void {
  if (user.role === Role.OWNER || user.role === Role.ADMIN) return;
  if (user.role === Role.SITE_MANAGER) {
    const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
    if (!record.area.siteManagerAssignments.some((item) => item.siteManagerId === user.id &&
      item.startDate <= today && (!item.endDate || item.endDate >= today))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    return;
  }
  const reportDate = toIsoDateOnly(record.reportDate);
  const history = record.area.assignments;
  const assignedOnReportDate = history.some((assignment) => {
    const assigneeId = "siteManagerId" in assignment ? assignment.siteManagerId : assignment.supervisorId;
    if (assigneeId !== user.id) return false;
    const start = toIsoDateOnly(assignment.startDate);
    const end = assignment.endDate ? toIsoDateOnly(assignment.endDate) : null;
    return reportDate >= start && (!end || reportDate <= end);
  });
  if (!assignedOnReportDate) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
}
