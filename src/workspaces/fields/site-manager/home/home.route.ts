import { Router } from "express";
import { FieldBootstrapController } from "../../../../shared/field-home/field-bootstrap.controller.js";
export const homeRouter = Router();
homeRouter.get("/", FieldBootstrapController.get);
