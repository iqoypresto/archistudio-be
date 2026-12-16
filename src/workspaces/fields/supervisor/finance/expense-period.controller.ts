import type { Request, Response } from "express";
import { ResponseHelper } from "../../../../core/http/response.helper.js";
import { validate } from "../../../../core/http/validate.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { ExpensePeriodService, expensePeriodQuery } from "./expense-period.service.js";

export class ExpensePeriodController {
  static async list(req: Request, res: Response) {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const result = await ExpensePeriodService.list(req.user, validate(expensePeriodQuery, req.query));
    // The extra range bound lets the client build month filters without loading all expenses.
    ResponseHelper.paginated(res, "Periode pengeluaran berhasil diambil.", result.data, result.meta, { earliestWeek: result.earliestWeek });
  }
}
