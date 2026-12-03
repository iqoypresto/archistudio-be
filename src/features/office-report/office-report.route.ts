import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../middlewares/auth.middleware.js";
import { RateLimitMiddleware } from "../../middlewares/rate-limit.middleware.js";
import { ReportController } from "../report/report.controller.js";
import { OfficeReportController } from "./office-report.controller.js";

export const officeReportRouter = Router();

officeReportRouter.use(AuthMiddleware.authenticate);
officeReportRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN));

officeReportRouter.get("/archive", OfficeReportController.listArchiveLegacy);
officeReportRouter.get("/", OfficeReportController.list);
officeReportRouter.get("/:id/pdf", RateLimitMiddleware.pdfExport, OfficeReportController.exportPdf);
officeReportRouter.get("/:id", OfficeReportController.detail);
officeReportRouter.patch(
  "/:id/revise",
  AuthMiddleware.authorizeRoles(Role.OWNER),
  ReportController.reviseReport,
);
