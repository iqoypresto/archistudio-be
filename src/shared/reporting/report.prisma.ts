import { Prisma, ReportStatus, type ReportType, type WeatherType } from "@prisma/client";
import type { ReportPhotoInput } from "./report.type.js";

export const REPORT_LIST_SELECT = Prisma.validator<Prisma.DailyReportSelect>()({
  id: true,
  reportNumber: true,
  reportDate: true,
  reportType: true,
  status: true,
  isLate: true,
  submittedAt: true,
  archivedAt: true,
  signedByName: true,
  signedByTitle: true,
  area: {
    select: {
      id: true,
      code: true,
      name: true,
      project: { select: { id: true, code: true, name: true, timezone: true, status: true, archivedAt: true } },
    },
  },
  supervisor: { select: { id: true, name: true, jobTitle: true, role: true } },
  _count: { select: { photos: true } },
});

export const REPORT_DETAIL_INCLUDE = Prisma.validator<Prisma.DailyReportInclude>()({
  area: {
    select: {
      id: true,
      code: true,
      name: true,
      deletedAt: true,
      project: {
        select: {
          id: true,
          code: true,
          name: true,
          timezone: true,
          status: true,
          archivedAt: true,
          startDate: true,
          endDate: true,
          routineHolidays: true,
          deletedAt: true,
        },
      },
      assignments: { select: { supervisorId: true, startDate: true, endDate: true } },
      siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } },
      reports: {
        where: { status: ReportStatus.SUBMITTED },
        select: { reportDate: true },
      },
    },
  },
  supervisor: { select: { id: true, name: true, jobTitle: true, role: true } },
  photos: { orderBy: { sortOrder: "asc" }, include: { storedFile: true } },
});

export interface ReportMutationData {
  reportType?: ReportType;
  progressText?: string | null;
  obstaclesText?: string | null;
  tomorrowPlanText?: string | null;
  weather?: WeatherType | null;
  workerCount?: number | null;
  noWorkReason?: string | null;
  locationText?: string | null;
}

export function buildPhotoCreateRows(photos: ReportPhotoInput[]) {
  return photos.map((photo) => ({
    storedFileId: photo.storedFileId,
    caption: photo.caption ?? null,
    sortOrder: photo.sortOrder,
    takenAt: photo.takenAt ? new Date(photo.takenAt) : null,
  }));
}

export type ReportListRecord = Prisma.DailyReportGetPayload<{
  select: typeof REPORT_LIST_SELECT;
}>;
export type ReportDetailRecord = Prisma.DailyReportGetPayload<{
  include: typeof REPORT_DETAIL_INCLUDE;
}>;
