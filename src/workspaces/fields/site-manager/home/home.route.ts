import { Router } from "express";
import { ManagerHomeController } from "./manager-home.controller.js";
export const homeRouter = Router();
homeRouter.get("/", ManagerHomeController.get);
