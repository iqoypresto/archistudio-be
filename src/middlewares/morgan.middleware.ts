import morgan from "morgan";
import { env } from "../configs/env.config.js";
import { logger } from "../configs/logger.config.js";

type HttpLogLevel = "error" | "warn" | "http" | "info";

function getHttpLogLevel(statusCode: number): HttpLogLevel {
  if (statusCode >= 500) return "error";
  if (statusCode >= 400) return "warn";
  if (statusCode >= 300) return "http";
  return "info";
}

export const morganMiddleware = morgan(
  (tokens, req, res) => {
    const method = tokens.method?.(req, res) ?? "UNKNOWN";
    const requestUrl = tokens.url?.(req, res) ?? "/";
    const path = requestUrl.split("?")[0] || "/";
    const statusCode = Number(tokens.status?.(req, res) ?? res.statusCode);
    const durationMs = Number(tokens["response-time"]?.(req, res) ?? 0);
    const responseLength = tokens.res?.(req, res, "content-length") ?? "-";
    const responseBytes = /^\d+$/.test(responseLength) ? Number(responseLength) : null;
    const message = `${method} ${path} ${statusCode} ${durationMs.toFixed(1)} ms ${responseBytes === null ? "size unknown" : `${responseBytes} B`}`;

    logger.log({
      level: getHttpLogLevel(statusCode),
      message,
      event: "http_request",
      method,
      path,
      statusCode,
      durationMs: Number(durationMs.toFixed(1)),
      responseBytes,
    });

    return undefined;
  },
  {
    skip: () => env.NODE_ENV === "test",
  },
);
