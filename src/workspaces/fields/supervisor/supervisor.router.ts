import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { homeRouter } from "./home/home.route.js";
import { fieldProjectRouter } from "./projects/project.route.js";
import { expenseRouter } from "./finance/expense.route.js";
import { reportRouter } from "./reports/report.route.js";

export const supervisorRouter = Router();
const router = supervisorRouter;
router.use(AuthMiddleware.authenticate, AuthMiddleware.authorizeRoles("SUPERVISOR"));
router.use("/home", homeRouter);
router.use("/projects", fieldProjectRouter);
router.use("/expenses", expenseRouter);
router.use("/reports", reportRouter);
