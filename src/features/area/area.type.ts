import type { ProjectStatus, Role } from "@prisma/client";
import type { z } from "zod";
import type { AreaValidation } from "./area.validation.js";

export type CreateAreaDTO = z.infer<typeof AreaValidation.BODY.create>;
export type UpdateAreaDTO = z.infer<typeof AreaValidation.BODY.update>;
export type AssignSupervisorDTO = z.infer<typeof AreaValidation.BODY.assignSupervisor>;
export type AssignSiteManagerDTO = z.infer<typeof AreaValidation.BODY.assignSiteManager>;

export interface ProjectLifecycleState {
  status: ProjectStatus;
  archivedAt?: Date | null;
}

export interface SupervisorSummary {
  id: string;
  name: string;
  username: string;
  phone: string;
  jobTitle: string;
  role?: Role;
  isActive?: boolean;
}

export interface ActiveAssignmentItem {
  id: string;
  supervisorId: string;
  startDate: Date;
  endDate: Date | null;
  supervisor: SupervisorSummary;
}

export interface SiteManagerAssignmentItem {
  id: string;
  siteManagerId: string;
  startDate: Date;
  endDate: Date | null;
  siteManager: { id: string; name: string };
}

export interface AreaListItem {
  id: string;
  projectId: string;
  code: string;
  name: string;
  createdAt: Date;
  updatedAt: Date;
  activeAssignment?: ActiveAssignmentItem | null;
  activeSiteManagerAssignment?: SiteManagerAssignmentItem | null;
  project?: ProjectLifecycleState;
}

export interface AssignmentHistoryItem {
  id: string;
  areaId: string;
  supervisorId: string;
  startDate: Date;
  endDate: Date | null;
  createdAt: Date;
  supervisor: SupervisorSummary;
  assignedBy: {
    id: string;
    name: string;
  };
}
