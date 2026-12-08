import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../../shared/auth/auth.middleware.js";
import { SiteManagerReportController } from "./site-manager-report.controller.js";

export const siteManagerReportRouter = Router();
siteManagerReportRouter.use(AuthMiddleware.authenticate);
siteManagerReportRouter.get("/obligations", AuthMiddleware.authorizeRoles("SITE_MANAGER"), SiteManagerReportController.obligations);
siteManagerReportRouter.get("/", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), SiteManagerReportController.list);
siteManagerReportRouter.post("/weekly", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER), SiteManagerReportController.createWeekly);
siteManagerReportRouter.post("/urgent", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER), SiteManagerReportController.createUrgent);
siteManagerReportRouter.get("/:reportId", AuthMiddleware.authorizeRoles(Role.SITE_MANAGER, Role.OWNER, Role.ADMIN), SiteManagerReportController.detail);
