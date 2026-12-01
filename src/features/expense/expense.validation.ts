import { ExpenseCategory } from "@prisma/client";
import { z } from "zod";

const dateOnly = z.iso.date();
const common = z.object({
  projectId: z.string().uuid(), areaId: z.string().uuid(), category: z.nativeEnum(ExpenseCategory),
  expenseDate: dateOnly, amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  description: z.string().trim().min(1).max(2000), proofStoredFileId: z.string().uuid(),
});

export class ExpenseValidation {
  static readonly PARAMS = { expenseId: z.object({ expenseId: z.string().uuid() }) };
  static readonly QUERY = {
    list: z.object({ projectId: z.string().uuid().optional(), areaId: z.string().uuid().optional(), dateFrom: dateOnly.optional(), dateTo: dateOnly.optional(), page: z.coerce.number().int().positive().default(1), pageSize: z.coerce.number().int().min(1).max(100).default(20) }),
    summary: z.object({ projectId: z.string().uuid(), weekStart: dateOnly }),
  };
  static readonly BODY = {
    create: common.extend({ expenseId: z.string().uuid() }),
    reviseRequest: z.object({ reason: z.string().trim().min(1).max(1000) }),
    revise: common.extend({ changeSummary: z.string().trim().min(1).max(1000) }),
  };
}
