import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { RateLimitMiddleware } from "../../../core/http/rate-limit.middleware.js";
import { PdfExportController } from "./pdf-export.controller.js";

export const pdfExportRouter = Router();

pdfExportRouter.use(AuthMiddleware.authenticate);
pdfExportRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN));

pdfExportRouter.get("/daily-report-pdf", RateLimitMiddleware.pdfExport, PdfExportController.exportDailyReportPdf);
pdfExportRouter.get("/monthly-report-pdf", RateLimitMiddleware.pdfExport, PdfExportController.exportMonthlyReportPdf);
pdfExportRouter.get("/monthly-report-summary", PdfExportController.getMonthlyReportSummary);
pdfExportRouter.get("/daily-report-range-pdf", RateLimitMiddleware.pdfExport, PdfExportController.exportDailyReportRangePdf);
