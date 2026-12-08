import { Router } from "express";
import { OfficeSmReportController } from "./office-sm-report.controller.js";
export const siteManagerReportRouter = Router();
siteManagerReportRouter.get("/", OfficeSmReportController.list);
siteManagerReportRouter.get("/:reportId", OfficeSmReportController.detail);
