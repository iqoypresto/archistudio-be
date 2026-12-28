import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "./core/config/prisma.client.js";
import { logger } from "./core/config/logger.config.js";
import { preflightStorageWorker, runStorageJob } from "./shared/storage/drive-storage-job.service.js";
import { storageWorkerFailureCode } from "./shared/storage/storage-job-diagnostics.js";

async function main() {
  const once = process.argv.includes("--once");
  const stop = new AbortController();
  const shutdown = () => stop.abort();
  process.once("SIGTERM", shutdown);
  process.once("SIGINT", shutdown);
  try {
    await preflightStorageWorker(stop.signal);
    logger.info("Storage worker preflight completed");
    do {
      try {
        const worked = await runStorageJob(stop.signal);
        if (!worked && !once) await delay(5_000, undefined, { signal: stop.signal });
      } catch (error) {
        if (!stop.signal.aborted) {
          logger.error("Storage worker cannot process jobs; check schema, root and database configuration", { code: storageWorkerFailureCode(error), phase: "claim-or-job" });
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
void main().catch(error => { logger.error("Storage worker stopped unexpectedly", { code: storageWorkerFailureCode(error) }); process.exitCode = 1; });
