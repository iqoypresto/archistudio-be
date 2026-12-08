import { Prisma } from "@prisma/client";

export const OFFICE_REPORT_LIST_SELECT = Prisma.validator<Prisma.DailyReportSelect>()({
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
      project: {
        select: { id: true, code: true, name: true, timezone: true, status: true, archivedAt: true },
      },
    },
  },
  supervisor: { select: { id: true, name: true, jobTitle: true, role: true } },
  _count: {
    select: {
      photos: true,
    },
  },
});

export const OFFICE_REPORT_DETAIL_INCLUDE = Prisma.validator<Prisma.DailyReportInclude>()({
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
          location: true,
          clientName: true,
          timezone: true,
          status: true,
          archivedAt: true,
          deletedAt: true,
        },
      },
    },
  },
  supervisor: { select: { id: true, name: true, jobTitle: true, role: true } },
  photos: { orderBy: { sortOrder: "asc" }, include: { storedFile: true } },
});

export type OfficeReportListRecord = Prisma.DailyReportGetPayload<{
  select: typeof OFFICE_REPORT_LIST_SELECT;
}>;

export type OfficeReportDetailRecord = Prisma.DailyReportGetPayload<{
  include: typeof OFFICE_REPORT_DETAIL_INCLUDE;
}>;
