import { limitUploadConcurrency } from "./upload-concurrency.middleware.js";
import { OwnerMaintenanceController } from "./owner-maintenance.controller.js";
import { UploadCleanupController } from "./upload-cleanup.controller.js";
import { authorizeUploadCleanup } from "./upload-cleanup.middleware.js";
import { Role } from "@prisma/client";
import express, { Router } from "express";
import { AuthMiddleware } from "../auth/auth.middleware.js";
import { RateLimitMiddleware } from "../../core/http/rate-limit.middleware.js";
import { UploadController } from "./upload.controller.js";

export const uploadRouter = Router();
uploadRouter.post("/cleanup", authorizeUploadCleanup, UploadCleanupController.cleanupUploadSessions);
uploadRouter.use(AuthMiddleware.authenticate);
uploadRouter.use(AuthMiddleware.authorizeRoles(Role.OWNER, Role.ADMIN, Role.SITE_MANAGER, Role.SUPERVISOR));

uploadRouter.post("/maintenance/cleanup", AuthMiddleware.authorizeRoles(Role.OWNER), OwnerMaintenanceController.cleanup);

uploadRouter.post("/sessions", RateLimitMiddleware.uploadSession, UploadController.createSession);
uploadRouter.get("/sessions/:uploadSessionId", UploadController.getStatus);
uploadRouter.put(
  "/sessions/:uploadSessionId/chunks",
  limitUploadConcurrency,
  RateLimitMiddleware.uploadChunk,
  express.raw({ type: "application/octet-stream", limit: "4mb" }),
  UploadController.uploadChunk,
);
uploadRouter.post("/sessions/:uploadSessionId/complete", limitUploadConcurrency, UploadController.complete);
uploadRouter.delete("/sessions/:uploadSessionId", UploadController.cancel);
