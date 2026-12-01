import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../middlewares/auth.middleware.js";
import { ReportController } from "./report.controller.js";
import { authorizeUploadCleanup } from "../../middlewares/upload-cleanup.middleware.js";
import { RateLimitMiddleware } from "../../middlewares/rate-limit.middleware.js";

export const reportRouter = Router();

reportRouter.post("/upload-sessions/cleanup", authorizeUploadCleanup, ReportController.cleanupUploadSessions);
reportRouter.use(AuthMiddleware.authenticate);

reportRouter.post(
  "/upload-sessions",
  AuthMiddleware.authorizeRoles(Role.SUPERVISOR),
  RateLimitMiddleware.uploadSession,
  ReportController.createUploadSession,
);

reportRouter.delete(
  "/upload-sessions/:sessionId",
  AuthMiddleware.authorizeRoles(Role.SUPERVISOR),
  ReportController.cancelUploadSession,
);

reportRouter.get(
  "/archive",
  AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN),
  ReportController.listArchive,
);

reportRouter.get(
  "/my-obligations",
  AuthMiddleware.authorizeRoles(Role.SUPERVISOR),
  ReportController.listMyReportWorkItems,
);

reportRouter.get(
  "/my-areas-status",
  AuthMiddleware.authorizeRoles(Role.SUPERVISOR),
  ReportController.getMyAreasStatus,
);

reportRouter.get(
  "/",
  AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN, Role.SITE_MANAGER, Role.SUPERVISOR),
  ReportController.listReports,
);

reportRouter.get(
  "/:id",
  AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN, Role.SITE_MANAGER, Role.SUPERVISOR),
  ReportController.getReportById,
);

reportRouter.post(
  "/submit",
  AuthMiddleware.authorizeRoles(Role.SUPERVISOR),
  ReportController.submitNew,
);

reportRouter.patch(
  "/:id/revise",
  AuthMiddleware.authorizeRoles(Role.OWNER, Role.SUPERVISOR),
  ReportController.reviseReport,
);

reportRouter.post(
  "/:id/revision-requests",
  AuthMiddleware.authorizeRoles(Role.SITE_MANAGER, Role.SUPERVISOR),
  ReportController.requestRevision,
);

