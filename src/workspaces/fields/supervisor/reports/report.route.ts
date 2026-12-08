import { Role } from "@prisma/client";
import { Router } from "express";
import { AuthMiddleware } from "../../../../shared/auth/auth.middleware.js";
import { ReportController } from "./report.controller.js";

import { RateLimitMiddleware } from "../../../../core/http/rate-limit.middleware.js";

export const reportRouter = Router();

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

