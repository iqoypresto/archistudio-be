import type { Request, Response } from "express";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { ResponseHelper } from "../../core/http/response.helper.js";
import { validate } from "../../core/http/validate.js";
import { ExpenseContextService } from "./expense-context.service.js";
import { ExpenseService } from "./expense.service.js";
import { ExpenseValidation } from "./expense.validation.js";

function actor(req: Request) {
  if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
  return req.user;
}

export class ExpenseController {
  static async context(req: Request, res: Response) {
    ResponseHelper.ok(res, "Konteks keuangan berhasil diambil.", await ExpenseContextService.get(actor(req).id));
  }

  static async exportCsv(req: Request, res: Response) {
    const query = validate(ExpenseValidation.QUERY.exportPeriod, req.query);
    const { csv, filename } = await ExpenseService.exportCsvPeriod(actor(req), query);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(csv);
  }

  static async exportXlsx(req: Request, res: Response) {
    const query = validate(ExpenseValidation.QUERY.exportPeriod, req.query);
    const { buffer, filename } = await ExpenseService.exportXlsxPeriod(actor(req), query);
    res.setHeader("Cache-Control", "private, no-store");
    res.setHeader("Content-Type", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    res.setHeader("Content-Disposition", `attachment; filename="${filename}"`);
    res.send(buffer);
  }

  static async create(req: Request, res: Response) {
    const body = validate(ExpenseValidation.BODY.create, req.body);
    ResponseHelper.created(res, "Pengeluaran berhasil dicatat.", await ExpenseService.create(actor(req), body));
  }

  static async list(req: Request, res: Response) {
    const query = validate(ExpenseValidation.QUERY.list, req.query);
    const result = await ExpenseService.list(actor(req), query);
    ResponseHelper.paginated(res, "Data pengeluaran berhasil diambil.", result.data, result.meta);
  }

  static async detail(req: Request, res: Response) {
    const { expenseId } = validate(ExpenseValidation.PARAMS.expenseId, req.params);
    ResponseHelper.ok(res, "Detail pengeluaran berhasil diambil.", await ExpenseService.detail(actor(req), expenseId));
  }

  static async periodSummary(req: Request, res: Response) {
    const query = validate(ExpenseValidation.QUERY.periodSummary, req.query);
    ResponseHelper.ok(res, "Rekap pengeluaran periode berhasil dihitung.", await ExpenseService.periodSummary(actor(req), query));
  }

  static async weeklySummary(req: Request, res: Response) {
    const query = validate(ExpenseValidation.QUERY.summary, req.query);
    ResponseHelper.ok(res, "Rekap mingguan berhasil dihitung.", await ExpenseService.weeklySummary(actor(req), query.projectId, query.weekStart, query.areaId));
  }
}
