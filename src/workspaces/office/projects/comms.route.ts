import { Router } from "express";
import { COMMS_ALLOWED_ROLES, COMMS_MUTATION_ROLES } from "../../../shared/guards/role-policy.js";
import { AuthMiddleware } from "../../../shared/auth/auth.middleware.js";
import { CommsController } from "./comms.controller.js";

/** Router Comms In & Out project (/projects/:projectId/comms & /comms, BR-35, K-02). */
export const commsRouter = Router({ mergeParams: true });

commsRouter.use(AuthMiddleware.authenticate);

commsRouter.get("/", AuthMiddleware.authorizeRoles(...COMMS_ALLOWED_ROLES), CommsController.listEntries);
commsRouter.post("/", AuthMiddleware.authorizeRoles(...COMMS_MUTATION_ROLES), CommsController.createEntry);
commsRouter.patch("/:id", AuthMiddleware.authorizeRoles(...COMMS_MUTATION_ROLES), CommsController.updateEntry);
