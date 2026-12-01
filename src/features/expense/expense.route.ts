import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../middlewares/auth.middleware.js";
import { ExpenseController } from "./expense.controller.js";

export const expenseRouter = Router();
expenseRouter.use(AuthMiddleware.authenticate);
expenseRouter.get("/", AuthMiddleware.authorizeRoles(Role.SUPERVISOR, Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), ExpenseController.list);
expenseRouter.get("/weekly-summary", AuthMiddleware.authorizeRoles(Role.SUPERVISOR, Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), ExpenseController.weeklySummary);
expenseRouter.get("/export", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), ExpenseController.exportCsv);
expenseRouter.post("/", AuthMiddleware.authorizeRoles(Role.SUPERVISOR), ExpenseController.create);
expenseRouter.get("/:expenseId", AuthMiddleware.authorizeRoles(Role.SUPERVISOR, Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), ExpenseController.detail);
expenseRouter.post("/:expenseId/revision-requests", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER), ExpenseController.requestRevision);
expenseRouter.patch("/:expenseId", AuthMiddleware.authorizeRoles(Role.SUPERVISOR), ExpenseController.revise);
