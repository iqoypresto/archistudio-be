import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "./core/config/prisma.client.js";
import { logger } from "./core/config/logger.config.js";
import { runStorageJob } from "./shared/storage/drive-storage-job.service.js";

async function main() {
  const once = process.argv.includes("--once");
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  try {
    do {
      try {
        const worked = await runStorageJob(stop.signal);
        if (!worked && !once) await delay(5_000, undefined, { signal: stop.signal });
      } catch {
        if (!stop.signal.aborted) {
          logger.error("Storage worker cannot process jobs; check schema, root and database configuration");
          if (once) { process.exitCode = 1; break; }
          await delay(30_000, undefined, { signal: stop.signal }).catch(() => undefined);
        }
      }
    } while (!once && !stop.signal.aborted);
  } finally {
    process.removeListener("SIGTERM", shutdown);
    process.removeListener("SIGINT", shutdown);
    await prisma.$disconnect();
  }
}
void main().catch(() => { logger.error("Storage worker stopped unexpectedly"); process.exitCode = 1; });
