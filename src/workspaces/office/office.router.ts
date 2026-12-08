import { Role } from "@prisma/client";
import { Router } from "express";
import { areaRouter, projectAreaRouter } from "./projects/area.route.js";
import { dashboardRouter } from "./dashboard/dashboard.route.js";
import { drawingRouter } from "./projects/drawing.route.js";
import { commsRouter } from "./projects/comms.route.js";
import { pdfExportRouter } from "./pdf-export/pdf-export.route.js";
import { paymentRouter } from "./freelance-payments/payment.route.js";
import { agentPaymentRouter } from "./agent-payment/agent-payment.route.js";
import { projectDocumentRouter } from "./projects/project-document.route.js";
import { officeReportRouter } from "./reports/office-report.route.js";

import { projectRouter } from "./projects/project.route.js";
import { userRouter } from "./members/user.route.js";
import { siteManagerReportRouter } from "./site-manager-reports/office-sm-report.route.js";
import { expenseRouter } from "./finance/expense.route.js";
import { AuthMiddleware } from "../../shared/auth/auth.middleware.js";

export const officeApiRouter = Router();
officeApiRouter.use(AuthMiddleware.authenticate);
officeApiRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN));

officeApiRouter.use("/projects/:projectId/drawings", drawingRouter);
officeApiRouter.use("/drawings", drawingRouter);
officeApiRouter.use("/projects/:projectId/documents", projectDocumentRouter);
officeApiRouter.use("/documents", projectDocumentRouter);
officeApiRouter.use("/projects/:projectId/comms", commsRouter);
officeApiRouter.use("/comms", commsRouter);
officeApiRouter.use("/projects/:projectId/areas", projectAreaRouter);
officeApiRouter.use("/projects", projectRouter);
officeApiRouter.use("/areas", areaRouter);
officeApiRouter.use("/reports", officeReportRouter);
officeApiRouter.use("/site-manager/reports", siteManagerReportRouter);
officeApiRouter.use("/expenses", expenseRouter);
officeApiRouter.use("/dashboard", dashboardRouter);
officeApiRouter.use("/exports", pdfExportRouter);
officeApiRouter.use("/payments", paymentRouter);
officeApiRouter.use("/hr/agents", agentPaymentRouter);
officeApiRouter.use("/users", userRouter);
