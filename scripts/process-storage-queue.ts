import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "../src/core/config/prisma.client.js";
import { storageRootId } from "../src/core/storage/drive-folder.constants.js";
import { runStorageJob } from "../src/shared/storage/drive-storage-job.service.js";
import { DriveStorageJobRepository } from "../src/shared/storage/drive-storage-job.repository.js";

/** Bounded operator drain; not a substitute for the persistent production worker. */
async function main() {
  const stop = AbortSignal.timeout(10 * 60_000), root = storageRootId();
  let attempts = 0;
  try {
    while (!stop.aborted && attempts < 50) {
      const rows = await DriveStorageJobRepository.list(root);
      const active = rows.filter(row => ["PENDING", "RUNNING", "RETRY_WAIT"].includes(String(row.status)));
      if (!active.length) break;
      if (await runStorageJob(stop)) { attempts += 1; continue; }
      await delay(5_000, undefined, { signal: stop });
    }
    const rows = await DriveStorageJobRepository.list(root);
    const counts: Record<string, number> = {};
    for (const row of rows) counts[String(row.status)] = (counts[String(row.status)] ?? 0) + 1;
    process.stdout.write(`${JSON.stringify({ attempts, jobs: counts, incomplete: rows.filter(row => row.status !== "DONE") })}\n`);
    if (rows.some(row => row.status !== "DONE")) process.exitCode = 2;
  } finally { await prisma.$disconnect(); }
}
void main().catch(() => { process.stderr.write("Storage queue drain failed; inspect job status\n"); process.exitCode = 1; });
