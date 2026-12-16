import { ProjectDocumentType } from "@prisma/client";
import { z } from "zod";
import { expenseDateSchema } from "../finance/expense-date.validation.js";

const MAX_FILE_BYTES = 5 * 1024 * 1024;
const fileSchema = z.object({
  requestId: z.string().uuid().optional(),
  fileName: z.string().trim().min(1).max(255),
  contentType: z.string().trim().min(1).max(160),
  fileSizeBytes: z.number().int().positive().max(MAX_FILE_BYTES),
});

export class UploadValidation {
  static readonly BODY = {
    fieldSession: z.object({
      reportSessionId: z.string().uuid(),
      areaId: z.string().uuid(),
      reportDate: z.iso.date(),
      photoOrder: z.number().int().min(1).max(15).default(1),
      file: fileSchema,
    }),
    fieldAttachmentSession: z.discriminatedUnion("purpose", [
      z.object({ purpose: z.literal("site-manager-report-photo"), areaId: z.string().uuid(), reportId: z.string().uuid(), photoOrder: z.number().int().min(1).max(20).optional(), file: fileSchema }),
      z.object({ purpose: z.literal("expense-proof"), areaId: z.string().uuid(), projectId: z.string().uuid(), expenseId: z.string().uuid(), expenseDate: expenseDateSchema, file: fileSchema }),
    ]),
    officeSession: z.discriminatedUnion("purpose", [
      z.object({ purpose: z.literal("report-photo"), reportId: z.string().uuid(), file: fileSchema }),
      z.object({ purpose: z.literal("payment-proof"), payeeId: z.string().uuid(), file: fileSchema }),
      z.object({ purpose: z.literal("drawing"), projectId: z.string().uuid(), file: fileSchema }),
      z.object({ purpose: z.literal("project-document"), projectId: z.string().uuid(), type: z.nativeEnum(ProjectDocumentType), file: fileSchema }),
      z.object({ purpose: z.literal("comms-attachment"), projectId: z.string().uuid(), file: fileSchema }),
    ]),
    chunkParams: z.object({ uploadSessionId: z.string().uuid() }),
    contentParams: z.object({ storedFileId: z.string().uuid() }),
    contentQuery: z.object({
      variant: z.enum(["full", "thumb"]).default("full"),
    }),
  };
}
