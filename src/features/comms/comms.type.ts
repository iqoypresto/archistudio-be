import type { CommsDirection, Role } from "@prisma/client";
import type { z } from "zod";
import type { PaginationMeta } from "../../types/pagination.type.js";
import type { CommsValidation } from "./comms.validation.js";

export type ListCommsQuery = z.infer<typeof CommsValidation.QUERY.list>;
export type CreateCommsDTO = z.infer<typeof CommsValidation.BODY.create>;
export type UpdateCommsDTO = z.infer<typeof CommsValidation.BODY.update>;

export interface CommsFindFilter {
  projectId: string;
  dateFrom?: Date;
  dateTo?: Date;
  direction?: CommsDirection;
  search?: string;
  hasAttachment?: boolean;
  sortOrder?: "asc" | "desc";
}

export interface PaginatedCommsResult {
  items: CommsEntryItem[];
  meta: PaginationMeta;
}

export interface CommsAttachmentInput {
  storedFileId: string;
}

export interface CommsActorSummary {
  id: string;
  name: string;
  role: Role;
}

export interface CommsEntryItem {
  id: string;
  projectId: string;
  direction: CommsDirection;
  entryDate: string;
  subject: string;
  note: string | null;
  attachmentStoredFileId: string | null;
  attachmentName: string | null;
  attachmentMime: string | null;
  attachmentBytes: number | null;
  attachmentUploadedAt: Date | null;
  attachmentContentPath: string | null;
  createdBy: CommsActorSummary;
  updatedBy: CommsActorSummary | null;
  createdAt: Date;
  updatedAt: Date;
}
