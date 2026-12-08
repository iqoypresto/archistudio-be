import { Router } from "express";
import { SupervisorReportReaderController } from "./supervisor-report.controller.js";
export const supervisorReportsRouter = Router();
supervisorReportsRouter.get("/", SupervisorReportReaderController.listReports);
supervisorReportsRouter.get("/:id", SupervisorReportReaderController.getReportById);
