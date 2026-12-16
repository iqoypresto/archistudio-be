import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { ExpenseController } from "../../../shared/finance/expense.controller.js";

export const expenseRouter = Router();
expenseRouter.use(AuthMiddleware.authenticate, AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN));
expenseRouter.get("/", ExpenseController.list);
expenseRouter.get("/summary", ExpenseController.periodSummary);
expenseRouter.get("/weekly-summary", ExpenseController.weeklySummary);
expenseRouter.get("/export", ExpenseController.exportCsv);
expenseRouter.get("/export-xlsx", ExpenseController.exportXlsx);
expenseRouter.get("/:expenseId", ExpenseController.detail);
