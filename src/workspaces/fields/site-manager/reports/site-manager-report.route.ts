import { SiteManagerPdfController } from "../../../../shared/site-manager-reports/site-manager-pdf.controller.js";
import { RateLimitMiddleware } from "../../../../core/http/rate-limit.middleware.js";
import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../../shared/auth/auth.middleware.js";
import { SiteManagerReportController } from "./site-manager-report.controller.js";

import { ManagerContextController } from "./site-manager-context.controller.js";

export const siteManagerReportRouter = Router();
siteManagerReportRouter.use(AuthMiddleware.authenticate);
siteManagerReportRouter.get("/form-context", ManagerContextController.form);
siteManagerReportRouter.post("/upload-sessions", ManagerContextController.initialize);
siteManagerReportRouter.get("/upload-sessions/:sessionId/status", ManagerContextController.status);
siteManagerReportRouter.delete("/upload-sessions/:sessionId", ManagerContextController.cancel);
siteManagerReportRouter.get("/obligations", AuthMiddleware.authorizeRoles("SITE_MANAGER"), SiteManagerReportController.obligations);
siteManagerReportRouter.get("/", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), SiteManagerReportController.list);
siteManagerReportRouter.post("/weekly", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER), SiteManagerReportController.createWeekly);
siteManagerReportRouter.post("/urgent", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER), SiteManagerReportController.createUrgent);
siteManagerReportRouter.get("/:reportId/pdf", RateLimitMiddleware.pdfExport, SiteManagerPdfController.download);
siteManagerReportRouter.get("/:reportId", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), SiteManagerReportController.detail);
