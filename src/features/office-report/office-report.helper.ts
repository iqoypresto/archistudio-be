import { Prisma, ReportStatus, RevisionRequestStatus, Role } from "@prisma/client";
import { parseDateOnlyUtc } from "../../helpers/date.helper.js";
import type { AuthenticatedUser } from "../../types/express.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { toIsoDateOnly } from "../report/report.helper.js";
import type { OfficeReportDetailRecord, OfficeReportListRecord } from "./office-report.prisma.js";
import type { OfficeReportDetail, OfficeReportListItem, OfficeReportListQuery } from "./office-report.type.js";

export function assertOfficeReportRole(user: AuthenticatedUser): void {
  if (user.role !== Role.OWNER && user.role !== Role.ADMIN) {
    throw new ResponseError("FORBIDDEN");
  }
}

function escapeLikeSearchTerm(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
}

export function buildOfficeReportsWhere(query: OfficeReportListQuery): Prisma.DailyReportWhereInput {
  const where: Prisma.DailyReportWhereInput = {
    status: ReportStatus.SUBMITTED,
    area: {
      deletedAt: null,
      ...(query.projectId ? { projectId: query.projectId } : {}),
      project: { deletedAt: null },
    },
    ...(query.areaId ? { areaId: query.areaId } : {}),
    ...(query.supervisorId ? { supervisorId: query.supervisorId } : {}),
    ...(query.reportType ? { reportType: query.reportType } : {}),
  };

  if (query.reportDate) {
    where.reportDate = parseDateOnlyUtc(query.reportDate);
  } else if (query.dateFrom || query.dateTo) {
    where.reportDate = {
      ...(query.dateFrom ? { gte: parseDateOnlyUtc(query.dateFrom) } : {}),
      ...(query.dateTo ? { lte: parseDateOnlyUtc(query.dateTo) } : {}),
    };
  }

  if (query.statusFilter === "REVISION_REQUESTED") {
    where.revisionRequests = { some: { status: RevisionRequestStatus.OPEN } };
  } else if (query.statusFilter === "LATE") {
    where.isLate = true;
  } else if (query.statusFilter === "ON_TIME") {
    where.isLate = false;
  }

  if (query.search) {
    const term = escapeLikeSearchTerm(query.search);
    where.OR = [
      { reportNumber: { contains: term, mode: "insensitive" } },
      { progressText: { contains: term, mode: "insensitive" } },
      { noWorkReason: { contains: term, mode: "insensitive" } },
      { area: { name: { contains: term, mode: "insensitive" } } },
      { area: { code: { contains: term, mode: "insensitive" } } },
      { area: { project: { name: { contains: term, mode: "insensitive" } } } },
      { area: { project: { code: { contains: term, mode: "insensitive" } } } },
      { supervisor: { name: { contains: term, mode: "insensitive" } } },
    ];
  }

  return where;
}

export function buildOfficeReportsOrderBy(
  sortBy: OfficeReportListQuery["sortBy"],
  sortOrder: OfficeReportListQuery["sortOrder"],
): Prisma.DailyReportOrderByWithRelationInput[] {
  return [{ [sortBy]: sortOrder }, { id: sortOrder }];
}

export function mapOfficeReportListItem(record: OfficeReportListRecord): OfficeReportListItem {
  return {
    id: record.id,
    reportNumber: record.reportNumber,
    reportDate: toIsoDateOnly(record.reportDate),
    reportType: record.reportType,
    status: record.status,
    isLate: record.isLate,
    lateLabel: record.isLate ? "Terlambat" : null,
    isRevised: record.isRevised,
    hasOpenRevisionRequest: record._count.revisionRequests > 0,
    submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
    signedByName: record.signedByName,
    signedByTitle: record.signedByTitle,
    photoCount: record._count.photos,
    area: { id: record.area.id, code: record.area.code, name: record.area.name },
    project: {
      id: record.area.project.id,
      code: record.area.project.code,
      name: record.area.project.name,
      timezone: record.area.project.timezone,
      status: record.area.project.status,
      archivedAt: record.area.project.archivedAt ? record.area.project.archivedAt.toISOString() : null,
    },
    supervisor: {
      id: record.supervisor.id,
      name: record.supervisor.name,
      jobTitle: record.supervisor.jobTitle,
      role: record.supervisor.role,
    },
  };
}

export function mapOfficeReportDetail(record: OfficeReportDetailRecord): OfficeReportDetail {
  return {
    id: record.id,
    reportNumber: record.reportNumber,
    reportDate: toIsoDateOnly(record.reportDate),
    reportType: record.reportType,
    status: record.status,
    isLate: record.isLate,
    lateLabel: record.isLate ? "Terlambat" : null,
    isRevised: record.isRevised,
    submittedAt: record.submittedAt ? record.submittedAt.toISOString() : null,
    archivedAt: record.archivedAt ? record.archivedAt.toISOString() : null,
    signedByName: record.signedByName,
    signedByTitle: record.signedByTitle,
    photoCount: record.photos.length,
    area: { id: record.area.id, code: record.area.code, name: record.area.name },
    project: {
      id: record.area.project.id,
      code: record.area.project.code,
      name: record.area.project.name,
      timezone: record.area.project.timezone,
      status: record.area.project.status,
      archivedAt: record.area.project.archivedAt ? record.area.project.archivedAt.toISOString() : null,
    },
    supervisor: record.supervisor,
    progressText: record.progressText,
    obstaclesText: record.obstaclesText,
    tomorrowPlanText: record.tomorrowPlanText,
    weather: record.weather,
    workerCount: record.workerCount,
    noWorkReason: record.noWorkReason,
    locationText: record.locationText,
    revisionNo: record.revisionNo,
    revisedAt: record.revisedAt ? record.revisedAt.toISOString() : null,
    photos: record.photos.map((photo) => ({
      id: photo.id,
      storedFileId: photo.storedFileId,
      contentPath: `/files/${photo.storedFileId}/content`,
      fileName: photo.storedFile.fileName,
      contentType: photo.storedFile.mimeType,
      fileSizeBytes: photo.storedFile.sizeBytes,
      caption: photo.caption,
      sortOrder: photo.sortOrder,
      takenAt: photo.takenAt ? photo.takenAt.toISOString() : null,
      uploadedAt: photo.storedFile.uploadedAt?.toISOString() ?? null,
    })),
    revisions: record.revisions.map((rev) => ({
      id: rev.id,
      revisionNo: rev.revisionNo,
      changeSummary: rev.changeSummary,
      previousSnapshotJson: rev.previousSnapshotJson,
      revisedByName: rev.revisedBy.name,
      createdAt: rev.createdAt.toISOString(),
    })),
    revisionRequests: record.revisionRequests.map((req) => ({
      id: req.id,
      reason: req.reason,
      createdAt: req.createdAt.toISOString(),
      requestedBy: req.requestedBy,
    })),
  };
}
