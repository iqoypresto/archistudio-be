import type { Request, Response, NextFunction } from "express";
import { ResponseError } from "../../core/errors/response-error.util.js";

const byUser = new Map<string, number>();
let total = 0;

/** Runs before the raw body parser, bounding live chunk buffers in each instance. */
export function limitUploadConcurrency(req: Request, res: Response, next: NextFunction) {
  const id = req.user?.id;
  if (!id) throw new ResponseError("AUTHENTICATION_REQUIRED");
  const current = byUser.get(id) ?? 0;
  if (current >= 3 || total >= 16) throw new ResponseError("RATE_LIMITED");
  byUser.set(id, current + 1); total += 1;
  let released = false;
  const release = () => {
    if (released) return;
    released = true; total -= 1;
    const count = (byUser.get(id) ?? 1) - 1;
    if (count) byUser.set(id, count); else byUser.delete(id);
  };
  res.once("finish", release); res.once("close", release);
  next();
}
