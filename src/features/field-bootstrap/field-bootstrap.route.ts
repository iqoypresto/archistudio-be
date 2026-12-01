import { Router } from "express";
import { FieldBootstrapController } from "./field-bootstrap.controller.js";

export const fieldBootstrapRouter = Router();
fieldBootstrapRouter.get("/", FieldBootstrapController.get);
