import { ExpenseCategory } from "@prisma/client";
import { z } from "zod";
import { expenseDateSchema } from "./expense-date.validation.js";

const dateOnly = z.iso.date();
const periodEnum = z.enum(["daily", "weekly", "monthly"]);

const common = z.object({
  projectId: z.string().uuid().optional(),
  areaId: z.string().uuid().optional(),
  category: z.nativeEnum(ExpenseCategory),
  expenseDate: expenseDateSchema,
  amount: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  description: z.string().trim().min(1).max(2000),
  proofStoredFileId: z.string().uuid(),
  proofStoredFileIds: z
    .array(z.string().uuid())
    .min(1)
    .max(10)
    .refine((ids) => new Set(ids).size === ids.length, "Bukti foto tidak boleh duplikat.")
    .optional(),
});

export class ExpenseValidation {
  static readonly PARAMS = { expenseId: z.object({ expenseId: z.string().uuid() }) };
  static readonly QUERY = {
    list: z.object({
      sortBy: z.enum(["newest", "oldest", "highest"]).optional(),
      category: z.nativeEnum(ExpenseCategory).optional(),
      projectId: z.string().uuid().optional(),
      areaId: z.string().uuid().optional(),
      dateFrom: dateOnly.optional(),
      dateTo: dateOnly.optional(),
      page: z.coerce.number().int().positive().default(1),
      pageSize: z.coerce.number().int().min(1).max(100).default(20),
    }),
    summary: z.object({
      category: z.nativeEnum(ExpenseCategory).optional(),
      projectId: z.string().uuid(),
      areaId: z.string().uuid().optional(),
      weekStart: dateOnly,
    }),
    periodSummary: z.object({
      projectId: z.string().uuid(),
      period: periodEnum.default("weekly"),
      anchorDate: dateOnly,
      areaId: z.string().uuid().optional(),
      category: z.nativeEnum(ExpenseCategory).optional(),
    }),
    exportPeriod: z
      .object({
        projectId: z.string().uuid(),
        period: periodEnum.optional(),
        anchorDate: dateOnly.optional(),
        weekStart: dateOnly.optional(),
        areaId: z.string().uuid().optional(),
        category: z.nativeEnum(ExpenseCategory).optional(),
      })
      .refine((q) => Boolean(q.anchorDate || q.weekStart), {
        message: "anchorDate atau weekStart wajib diisi.",
      }),
  };
  static readonly BODY = {
    create: common
      .extend({ expenseId: z.string().uuid() })
      .refine((body) => !body.proofStoredFileIds || body.proofStoredFileIds[0] === body.proofStoredFileId, {
        path: ["proofStoredFileIds"],
        message: "Bukti utama harus sesuai foto pertama.",
      }),
  };
}
