import type { NextFunction, Request, Response } from "express";
import { ResponseError } from "../errors/response-error.util.js";
import { consumeRateLimitBucket } from "./rate-limit.repository.js";

const FIFTEEN_MINUTES = 15 * 60_000;
const ONE_HOUR = 60 * 60_000;

interface RateLimitSubject {
  scope: string;
  value: string;
  limit: number;
  windowMs: number;
}

function clientIp(req: Request): string {
  return req.ip || req.socket.remoteAddress || "unknown";
}

function loginSubjects(req: Request): RateLimitSubject[] {
  const subjects: RateLimitSubject[] = [
    { scope: "login-ip", value: clientIp(req), limit: 120, windowMs: FIFTEEN_MINUTES },
  ];
  const identifier = req.body?.identifier;
  if (typeof identifier === "string" && identifier.length <= 128) {
    subjects.push({
      scope: "login-identifier",
      value: identifier,
      limit: 12,
      windowMs: FIFTEEN_MINUTES,
    });
  }
  return subjects;
}

function actorSubjects(req: Request, scope: string, limit: number): RateLimitSubject[] {
  if (!req.user) return [];
  return [{ scope, value: req.user.id, limit, windowMs: ONE_HOUR }];
}

function createRateLimiter(getSubjects: (req: Request) => RateLimitSubject[]) {
  return async (req: Request, res: Response, next: NextFunction): Promise<void> => {
    try {
      for (const subject of getSubjects(req)) {
        const result = await consumeRateLimitBucket(
          subject.scope,
          subject.value,
          new Date(),
          subject.windowMs,
        );
        if (result.hits <= subject.limit) continue;
        const retrySeconds = Math.max(1, Math.ceil((result.resetAt.getTime() - Date.now()) / 1000));
        res.setHeader("Retry-After", String(retrySeconds));
        throw new ResponseError("RATE_LIMITED");
      }
      next();
    } catch (error) {
      next(error);
    }
  };
}

export const RateLimitMiddleware = {
  login: createRateLimiter(loginSubjects),
  uploadChunk: createRateLimiter((req) => actorSubjects(req, "upload-chunk", 600)),
  uploadSession: createRateLimiter((req) => actorSubjects(req, "upload-session", 80)),
  pdfExport: createRateLimiter((req) => actorSubjects(req, "pdf-export", 30)),
  storageEnsure: createRateLimiter((req) => actorSubjects(req, "storage-ensure", 180)),
};
