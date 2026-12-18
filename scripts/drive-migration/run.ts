import { prisma } from "../../src/core/config/prisma.client.js";
import { RuntimeLeaseRepository } from "../../src/core/database/runtime-lease.repository.js";
import { assertStorageNamespace } from "../../src/shared/storage/drive-storage-job.service.js";
import { DriveError } from "../../src/core/storage/drive-error.js";
import { ResponseError } from "../../src/core/errors/response-error.util.js";
import type { StorageOptions } from "./cli-options.js";
import { StorageJournal } from "./journal.js";

export function safeFailure(error: unknown): string {
  if (error instanceof DriveError) return [403, 404].includes(error.httpStatus) && !error.retryable ? "missingOrInaccessible" : `${error.httpStatus}:${error.reason}`;
  return error instanceof ResponseError ? error.code : "operationFailed";
}

export async function withStorageRun(options: StorageOptions, action: (signal: AbortSignal, journal?: StorageJournal) => Promise<void>, logRequired = false) {
  const stop = new AbortController();
  let journal: StorageJournal | undefined, timer: ReturnType<typeof setInterval> | undefined;
  let renewal: Promise<void> = Promise.resolve();
  let token: string | null = null;
  const key = `drive-maintenance:${options.root}`;
  try {
    if (options.apply) {
      if (logRequired && !options.log) throw new Error("Apply requires --log path to durable NDJSON");
      await assertStorageNamespace(AbortSignal.timeout(30_000));
      token = await RuntimeLeaseRepository.claim(key, 120_000);
      if (!token) throw new ResponseError("CONFLICT", "Pekerjaan storage lain masih berjalan.");
      if (options.log) journal = await StorageJournal.open(options.log);
      if (journal?.previous.some(entry => entry.root !== options.root)) throw new Error("Journal root does not match");
      timer = setInterval(() => {
        renewal = renewal.then(async () => {
          if (!await RuntimeLeaseRepository.renew(key, token!, 120_000)) stop.abort();
        }).catch(() => { stop.abort(); });
      }, 30_000);
    }
    await action(stop.signal, journal);
    stop.signal.throwIfAborted();
  } finally {
    if (timer) clearInterval(timer);
    stop.abort(); await renewal;
    await journal?.close();
    if (token) await RuntimeLeaseRepository.release(key, token);
  }
}

export function finishCli(main: () => Promise<void>) {
  void main().catch(error => { process.stderr.write(`${safeFailure(error)}: storage command failed; inspect options and operator runbook.\n`); process.exitCode = 1; })
    .finally(() => prisma.$disconnect());
}
