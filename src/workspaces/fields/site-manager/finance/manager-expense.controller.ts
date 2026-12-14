import type { Request, Response } from "express";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { validate } from "../../../../core/http/validate.js";
import { ExpenseValidation } from "../../../../shared/finance/expense.validation.js";
import { ManagerExpenseService } from "./manager-expense.service.js";
function actor(req: Request) { if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED"); return req.user; }
import { z } from "zod";
import { ExpenseCategory } from "@prisma/client";
import { ManagerExportService } from "./manager-export.service.js";
export class ManagerExpenseController {
  static async export(req: Request, res: Response) {
    const query = validate(ExpenseValidation.QUERY.summary.extend({ category: z.nativeEnum(ExpenseCategory).optional() }), req.query);
    const buffer = await ManagerExportService.export(actor(req), query);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="pengeluaran-sm-${query.weekStart}.xlsx"`);
    res.send(buffer);
  }
  static async context(req: Request, res: Response) {
    const q = validate(z.object({ weekStart: z.iso.date().optional() }), req.query);
    ResponseHelper.ok(res, "Konteks keuangan SM.", await ManagerExpenseService.context(actor(req), q.weekStart));
  }
  static async summary(req: Request, res: Response) {
    const q = validate(ExpenseValidation.QUERY.summary, req.query);
    ResponseHelper.ok(res, "Ringkasan keuangan SM.", await ManagerExpenseService.summary(actor(req), q.projectId, q.weekStart, q.areaId, q.category));
  }
}
