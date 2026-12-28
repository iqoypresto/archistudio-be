import { Prisma, ProjectStatus } from "@prisma/client";



export const projectSelect = Prisma.validator<Prisma.ProjectSelect>()({
  id: true,
  code: true,
  name: true,
  location: true,
  clientName: true,
  startDate: true,
  operationalStartDate: true,
  endDate: true,
  status: true,
  timezone: true,
  routineHolidays: true,
  completedAt: true,
  createdAt: true,
  updatedAt: true,
  _count: {
    select: {
      areas: { where: { deletedAt: null } },
    },
  },
});

export function buildSearchFilter(search?: string): Prisma.ProjectWhereInput {
  if (!search) return {};
  return {
    OR: [
      { name: { contains: search, mode: "insensitive" } },
      { code: { contains: search, mode: "insensitive" } },
      { location: { contains: search, mode: "insensitive" } },
      { clientName: { contains: search, mode: "insensitive" } },
    ],
  };
}

export interface FindProjectsParams {
  skip: number;
  take: number;
  search?: string;
  status?: ProjectStatus;
  sortBy?: "name" | "code" | "startDate" | "createdAt";
  sortOrder?: "asc" | "desc";
  supervisorUserId?: string;
  siteManagerUserId?: string;
}
