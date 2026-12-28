import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { RateLimitMiddleware } from "../../../core/http/rate-limit.middleware.js";
import { ProjectController } from "./project.controller.js";

export const projectRouter = Router();

projectRouter.use(AuthMiddleware.authenticate);
projectRouter.get("/:id/storage-status", AuthMiddleware.authorizeRoles("OWNER", "ADMIN"), ProjectController.getStorageStatus);
projectRouter.post("/:id/storage-ensure", AuthMiddleware.authorizeRoles("OWNER", "ADMIN"), RateLimitMiddleware.storageEnsure, ProjectController.ensureStorage);

projectRouter.get(
  "/",
  AuthMiddleware.authorizeRoles("OWNER", "ADMIN", "SITE_MANAGER", "SUPERVISOR"),
  ProjectController.getProjects,
);

projectRouter.get(
  "/:id",
  AuthMiddleware.authorizeRoles("OWNER", "ADMIN", "SITE_MANAGER", "SUPERVISOR"),
  ProjectController.getProjectById,
);

projectRouter.post(
  "/",
  AuthMiddleware.authorizeRoles("OWNER", "ADMIN"),
  ProjectController.createProject,
);

projectRouter.patch(
  "/:id",
  AuthMiddleware.authorizeRoles("OWNER", "ADMIN"),
  ProjectController.updateProject,
);
