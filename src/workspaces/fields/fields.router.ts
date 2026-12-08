import { Router } from "express";
import { supervisorRouter } from "./supervisor/supervisor.router.js";
import { siteManagerRouter } from "./site-manager/site-manager.router.js";
export const fieldsRouter = Router();
fieldsRouter.use("/supervisor", supervisorRouter);
fieldsRouter.use("/site-manager", siteManagerRouter);
