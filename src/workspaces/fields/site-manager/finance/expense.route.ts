import { Router } from "express";
import { ExpenseController } from "../../../../shared/finance/expense.controller.js";
export const expenseRouter = Router();
expenseRouter.get("/", ExpenseController.list);
expenseRouter.get("/weekly-summary", ExpenseController.weeklySummary);
expenseRouter.get("/export", ExpenseController.exportCsv);
expenseRouter.get("/:expenseId", ExpenseController.detail);
