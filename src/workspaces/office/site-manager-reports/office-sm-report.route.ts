import { SiteManagerPdfController } from "../../../shared/site-manager-reports/site-manager-pdf.controller.js";
import { RateLimitMiddleware } from "../../../core/http/rate-limit.middleware.js";
import { Router } from "express";
import { OfficeSmReportController } from "./office-sm-report.controller.js";
export const siteManagerReportRouter = Router();
siteManagerReportRouter.get("/", OfficeSmReportController.list);
siteManagerReportRouter.get("/:reportId/pdf", RateLimitMiddleware.pdfExport, SiteManagerPdfController.download);
siteManagerReportRouter.get("/:reportId", OfficeSmReportController.detail);
