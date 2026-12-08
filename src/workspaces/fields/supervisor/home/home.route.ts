import { Router } from "express";
import { SupervisorHomeController } from "./home.controller.js";
export const homeRouter = Router();
homeRouter.get("/", SupervisorHomeController.get);
