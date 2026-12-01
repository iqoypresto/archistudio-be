import type { Request, Response } from "express";
import { ResponseHelper } from "../../helpers/response.helper.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { validate } from "../../validations/validate.js";
import { ExpenseService } from "./expense.service.js";
import { ExpenseValidation } from "./expense.validation.js";

function actor(req: Request) {
  if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
  return req.user;
}

export class ExpenseController {
  static async exportCsv(req: Request, res: Response) {
    const query = validate(ExpenseValidation.QUERY.summary, req.query);
    const csv = await ExpenseService.exportCsv(actor(req), query.projectId, query.weekStart);
    res.setHeader("Content-Type", "text/csv; charset=utf-8");
    res.setHeader("Content-Disposition", `attachment; filename="pengeluaran-${query.weekStart}.csv"`);
    res.send(csv);
  }
  static async create(req: Request, res: Response) { const body = validate(ExpenseValidation.BODY.create, req.body); ResponseHelper.created(res, "Pengeluaran berhasil dicatat.", await ExpenseService.create(actor(req), body)); }
  static async list(req: Request, res: Response) { const query = validate(ExpenseValidation.QUERY.list, req.query); const result = await ExpenseService.list(actor(req), query); ResponseHelper.paginated(res, "Data pengeluaran berhasil diambil.", result.data, result.meta); }
  static async detail(req: Request, res: Response) { const { expenseId } = validate(ExpenseValidation.PARAMS.expenseId, req.params); ResponseHelper.ok(res, "Detail pengeluaran berhasil diambil.", await ExpenseService.detail(actor(req), expenseId)); }
  static async weeklySummary(req: Request, res: Response) { const query = validate(ExpenseValidation.QUERY.summary, req.query); ResponseHelper.ok(res, "Rekap mingguan berhasil dihitung.", await ExpenseService.weeklySummary(actor(req), query.projectId, query.weekStart)); }
  static async requestRevision(req: Request, res: Response) { const { expenseId } = validate(ExpenseValidation.PARAMS.expenseId, req.params); const body = validate(ExpenseValidation.BODY.reviseRequest, req.body); ResponseHelper.created(res, "Permintaan revisi berhasil diajukan.", await ExpenseService.requestRevision(actor(req), expenseId, body.reason)); }
  static async revise(req: Request, res: Response) { const { expenseId } = validate(ExpenseValidation.PARAMS.expenseId, req.params); const body = validate(ExpenseValidation.BODY.revise, req.body); ResponseHelper.ok(res, "Pengeluaran berhasil direvisi.", await ExpenseService.revise(actor(req), expenseId, body)); }
}
