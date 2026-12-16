import { csrfProtection } from "./shared/auth/csrf.middleware.js";
import cors from "cors";
import express from "express";
import helmet from "helmet";
import { env } from "./core/config/env.config.js";
import { errorHandler } from "./core/http/error-handler.middleware.js";
import { morganMiddleware } from "./core/http/morgan.middleware.js";
import { apiRouter } from "./workspaces/router.js";
import { ResponseError } from "./core/errors/response-error.util.js";

const corsOrigins = env.CORS_ORIGIN.split(",")
  .map((origin) => origin.trim())
  .filter(Boolean);

export const app = express();

const trustProxyValue = env.TRUST_PROXY.trim();
if (trustProxyValue === "true") app.set("trust proxy", true);
else if (trustProxyValue !== "false") {
  const hops = Number(trustProxyValue);
  app.set(
    "trust proxy",
    Number.isInteger(hops) && hops >= 0
      ? hops
      : trustProxyValue.split(",").map((value) => value.trim()),
  );
}

app.use(helmet());
app.use(cors({ origin: corsOrigins, credentials: true }));
app.use(express.json({ limit: "1mb" }));
app.use(morganMiddleware);

app.use("/api/v1", csrfProtection, apiRouter);

app.use((_req, _res, next) => {
  next(new ResponseError("RESOURCE_NOT_FOUND"));
});

app.use(errorHandler);

export default app;
