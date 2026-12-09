import { Prisma } from "@prisma/client";
import { setTimeout as delay } from "node:timers/promises";

/** Retry only aborted transactions; callers keep external I/O and response reads outside. */
export async function retryTransaction<T>(operation: () => Promise<T>): Promise<T> {
  for (let attempt = 0; ; attempt += 1) {
    try { return await operation(); }
    catch (error) {
      const retryable = error instanceof Prisma.PrismaClientKnownRequestError &&
        (error.code === "P2034" || error.code === "P2010" && ["40001", "40P01"].includes(String(error.meta?.code))) ||
        error instanceof Prisma.PrismaClientUnknownRequestError && /PostgresError \{ code: "(?:40001|40P01)"/.test(error.message);
      if (!retryable || attempt >= 2) throw error;
      await delay(75 * 2 ** attempt + Math.floor(Math.random() * 75));
    }
  }
}
