import { Router } from "express";
import { SupervisorReportReaderController } from "./supervisor-report.controller.js";
import { RateLimitMiddleware } from "../../../../core/http/rate-limit.middleware.js";
import { SupervisorReportPdfController } from "./supervisor-report-pdf.controller.js";
export const supervisorReportsRouter = Router();
supervisorReportsRouter.get("/", SupervisorReportReaderController.listReports);
supervisorReportsRouter.get("/:id/pdf", RateLimitMiddleware.pdfExport, SupervisorReportPdfController.download);
supervisorReportsRouter.get("/:id", SupervisorReportReaderController.getReportById);
