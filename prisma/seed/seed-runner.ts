import { createHash } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";
import bcrypt from "bcryptjs";
import { Prisma } from "@prisma/client";
import { prisma } from "../../src/core/config/prisma.client.js";
import { env } from "../../src/core/config/env.config.js";
import { chooseSeedAssets, seedAssets, verifySeedAssets } from "./seed-asset.js";
import { databaseFingerprint, seedConfig, seedId } from "./seed-config.js";
import { seedAccounts } from "./seed-data.js";
import { createSeedFoundation } from "./seed-foundation.repository.js";
import { createSeedReports } from "./seed-report.repository.js";
import { createSeedFinance } from "./seed-finance.repository.js";
import { resetSeedTables } from "./seed-reset.repository.js";
import { readSeedSnapshot, seedSnapshot, type SeedSnapshot } from "./seed-snapshot.repository.js";

const serialize = (value: unknown) => JSON.stringify(value, (_key, entry: unknown) =>
  typeof entry === "bigint" ? entry.toString() : entry, 2);
export const seedSnapshotHash = (snapshot: SeedSnapshot) => createHash("sha256").update(serialize(snapshot)).digest("hex");

async function createComms(tx: Prisma.TransactionClient, date: string) {
  await tx.commsEntry.create({ data: { id: seedId("comms:inbound"), projectId: seedId("project:office"),
    direction: "INBOUND", entryDate: new Date(`${date}T00:00:00Z`), subject: "Permintaan jadwal pekerjaan minggu ini",
    note: "Mohon konfirmasi jadwal pemasangan dan pemeriksaan bersama.", createdById: seedId("user:admin") } });
  await tx.commsEntry.create({ data: { id: seedId("comms:outbound"), projectId: seedId("project:interior"),
    direction: "OUTBOUND", entryDate: new Date(`${date}T00:00:00Z`), subject: "Konfirmasi pengiriman material",
    note: "Pengiriman dilakukan bertahap untuk menjaga akses lapangan.", createdById: seedId("user:owner") } });
}
async function saveBackup(snapshot: SeedSnapshot, assets: unknown, fingerprint: string) {
  const directory = path.resolve(".local-backups", `seed-${Date.now()}`);
  await mkdir(directory, { recursive: true });
  await writeFile(path.join(directory, "database.json"), serialize({ databaseFingerprint: fingerprint, snapshot }), { mode: 0o600, flag: "wx" });
  await writeFile(path.join(directory, "assets.json"), serialize(assets), { mode: 0o600, flag: "wx" });
  return directory;
}
export async function runSeed() {
  const config = seedConfig();
  const snapshot = await seedSnapshot();
  const fingerprint = databaseFingerprint(env.DATABASE_URL);
  const hash = seedSnapshotHash(snapshot);
  const source = await seedAssets(snapshot, config.assetsPath);
  const assets = chooseSeedAssets(source);
  const selected = Object.values(assets).flat();
  process.stdout.write(`${serialize({ mode: config.apply ? "apply" : "preview", databaseFingerprint: fingerprint,
    snapshotHash: hash, referenceDate: config.date,
    existing: Object.fromEntries(Object.entries(snapshot).map(([key, rows]) => [key, rows.length])),
    proposed: { users: seedAccounts.map(a => a.username), projects: 4, areas: 5, dailyReports: 12,
      managerReports: 3, expenses: 4, agentContracts: 3, agentPayments: 2, freelancePayments: 2, storedFiles: selected.length },
    missingDriveFilesExcluded: snapshot.files.filter(f => f.status === "READY" && !f.driveFileId?.trim()).length })}\n`);
  if (!config.apply) return;
  if (!config.reset || config.expectedFingerprint !== fingerprint || config.expectedSnapshot !== hash) {
    throw new Error("Reset memerlukan --apply --reset serta --database dan --snapshot dari preview terbaru.");
  }
  if (!process.env.SEED_REFERENCE_DATE) throw new Error("Tetapkan SEED_REFERENCE_DATE dari preview agar dataset dapat diulang.");
  // All remote checks finish before any deletion. No Drive objects are deleted or uploaded.
  await verifySeedAssets(selected);
  const backup = await saveBackup(snapshot, source, fingerprint);
  const passwordHash = await bcrypt.hash("12345678", 12);
  const result = await prisma.$transaction(async tx => {
    if (seedSnapshotHash(await readSeedSnapshot(tx)) !== hash) throw new Error("Database berubah setelah preview; reset dibatalkan.");
    await resetSeedTables(tx);
    await createSeedFoundation(tx, config.date, passwordHash);
    await createSeedReports(tx, config.date, assets);
    await createSeedFinance(tx, config.date, assets);
    await createComms(tx, config.date);
    return { users: await tx.user.count(), projects: await tx.project.count(), dailyReports: await tx.dailyReport.count(),
      managerReports: await tx.siteManagerReport.count(), expenses: await tx.expense.count(), files: await tx.storedFile.count() };
  }, { isolationLevel: Prisma.TransactionIsolationLevel.Serializable, maxWait: 5_000, timeout: 60_000 });
  process.stdout.write(`${serialize({ completed: result, backup })}\n`);
}
