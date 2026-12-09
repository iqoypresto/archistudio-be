import { Prisma } from "@prisma/client";
import { ResponseError } from "./response-error.util.js";

/** Prisma v6/pg exposes trigger check violations as UnknownRequestError, not P2004. */
export function mapStoredFileGuardError(error: unknown): ResponseError | null {
  if (!(error instanceof Prisma.PrismaClientUnknownRequestError || error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  const guard = /PostgresError \{ code: "23514", message: "(?:File is unavailable or already attached|Attached files cannot be cancelled or deleted)"/;
  return guard.test(error.message) ? new ResponseError("INVALID_FILE_REFERENCE") : null;
}
