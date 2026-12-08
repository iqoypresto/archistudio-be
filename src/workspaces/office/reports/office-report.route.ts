import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { RateLimitMiddleware } from "../../../core/http/rate-limit.middleware.js";
import { OfficeReportController } from "./office-report.controller.js";

export const officeReportRouter = Router();

officeReportRouter.use(AuthMiddleware.authenticate);
officeReportRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN));

officeReportRouter.get("/archive", OfficeReportController.listArchiveLegacy);
officeReportRouter.get("/", OfficeReportController.list);
officeReportRouter.get("/:id/pdf", RateLimitMiddleware.pdfExport, OfficeReportController.exportPdf);
officeReportRouter.get("/:id", OfficeReportController.detail);
