import { Role } from "@prisma/client";
import { Router } from "express";
import { RateLimitMiddleware } from "../../../core/http/rate-limit.middleware.js";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { SiteManagerPdfController } from "../../../shared/site-manager-reports/site-manager-pdf.controller.js";
import { OfficeSmReportController } from "./office-sm-report.controller.js";

export const siteManagerReportRouter = Router();
siteManagerReportRouter.use(AuthMiddleware.authenticate);
siteManagerReportRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN));
siteManagerReportRouter.get("/", OfficeSmReportController.list);
siteManagerReportRouter.get("/:reportId/pdf", RateLimitMiddleware.pdfExport, SiteManagerPdfController.download);
siteManagerReportRouter.get("/:reportId", OfficeSmReportController.detail);
