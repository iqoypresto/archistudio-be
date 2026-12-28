import type { ProjectStatus } from "@prisma/client";
import type { z } from "zod";
import type { ProjectValidation } from "./project.validation.js";

export type GetProjectsQuery = z.infer<typeof ProjectValidation.QUERY.getProjects>;
export type CreateProjectDTO = z.infer<typeof ProjectValidation.BODY.create>;
export type UpdateProjectDTO = z.infer<typeof ProjectValidation.BODY.update>;

export interface ProjectStatusCounts {
  all: number;
  PERSIAPAN: number;
  BERJALAN: number;
  SELESAI: number;
}

export interface ProjectListItem {
  id: string;
  code: string;
  name: string;
  location: string;
  clientName: string;
  startDate: Date;
  operationalStartDate?: Date | null;
  endDate: Date | null;
  status: ProjectStatus;
  timezone: string;
  routineHolidays: number[];
  completedAt?: Date | null;
  createdAt: Date;
  updatedAt: Date;
  _count?: {
    areas: number;
    drawings?: number;
    commsEntries?: number;
    documents?: number;
  };
}

interface ProjectAreaSummary {
  id: string;
  code: string;
  name: string;
}

export interface ProjectDetail extends ProjectListItem {
  areas: ProjectAreaSummary[];
}

export type ProjectAccessMeta = Pick<
  ProjectListItem,
  "id" | "status" | "timezone" | "startDate" | "endDate" | "code"
> &
  Partial<Pick<ProjectListItem, "name" | "location" | "clientName" | "routineHolidays" | "operationalStartDate">>;
