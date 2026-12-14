import { Router } from "express";
import { AuthMiddleware } from "./auth.middleware.js";
import { RateLimitMiddleware } from "../../core/http/rate-limit.middleware.js";
import { AuthController } from "./auth.controller.js";

export const authRouter = Router();

authRouter.get("/csrf", AuthController.csrf);
authRouter.post("/login", RateLimitMiddleware.login, AuthController.login);
authRouter.post("/refresh", AuthController.refresh);
authRouter.post("/logout", AuthController.logout);
authRouter.get("/me", AuthMiddleware.requireSessionCookie, AuthMiddleware.authenticate, AuthController.getMe);
