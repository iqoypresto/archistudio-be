import { Router } from "express";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { ProjectController } from "./project.controller.js";

export const projectRouter = Router();

projectRouter.use(AuthMiddleware.authenticate);

projectRouter.get(
  "/",
  AuthMiddleware.authorizeRoles("OWNER", "ADMIN", "SITE_MANAGER", "SUPERVISOR"),
  ProjectController.getProjects,
);

projectRouter.get(
  "/archive",
  AuthMiddleware.authorizeRoles("OWNER", "ADMIN"),
  ProjectController.getArchivedProjects,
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

projectRouter.post(
  "/:id/complete",
  AuthMiddleware.authorizeRoles("OWNER"),
  ProjectController.completeProject,
);

projectRouter.post(
  "/:id/archive",
  AuthMiddleware.authorizeRoles("OWNER"),
  ProjectController.archiveProject,
);

projectRouter.post(
  "/:id/restore",
  AuthMiddleware.authorizeRoles("OWNER"),
  ProjectController.restoreProject,
);
