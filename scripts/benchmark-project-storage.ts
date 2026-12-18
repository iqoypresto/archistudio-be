import "dotenv/config";
import { spawn } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import { resolve, join } from "node:path";
import { setTimeout as delay } from "node:timers/promises";
import { prisma } from "../src/core/config/prisma.client.js";
import { ProjectService } from "../src/workspaces/office/projects/project.service.js";
import { ProjectValidation } from "../src/shared/projects/project.validation.js";
import { PROJECT_PURPOSES } from "../src/core/storage/drive-folder.constants.js";
import { cleanupFixture, verifyFixture } from "./drive-benchmark/cleanup.js";

const directory = resolve(".local-backups", `storage-benchmark-${new Date().toISOString().replace(/[:.]/g, "-")}`);
const fixtures: { id: string; code: string }[] = [];
const results: unknown[] = [];
const cleanup: unknown[] = [];

async function waitUntilReady(id: string) {
  let claimedAt: Date | null = null;
  let retrySeen = false;
  const deadline = performance.now() + 180_000;
  while (performance.now() < deadline) {
    const job = await prisma.driveStorageJob.findFirstOrThrow({ where: { projectId: id } });
    const folders = await prisma.driveFolder.findMany({ where: { projectId: id }, orderBy: { lastVerifiedAt: "asc" } });
    if (job.status === "RUNNING" && !claimedAt) claimedAt = job.updatedAt;
    if (job.status === "RETRY_WAIT") retrySeen = true;
    if (job.status === "BLOCKED") throw new Error(`Fixture job blocked: ${job.lastErrorCode}`);
    if (job.status === "DONE" && folders.length === 7 && folders.every(folder => folder.status === "READY")) {
      return { jobCreatedAt: job.createdAt, jobDoneAt: job.updatedAt, claimedAt, retrySeen,
        milestones: folders.map(folder => ({ scope: folder.scopeKey.split(":").at(-1), readyAt: folder.lastVerifiedAt })),
        queueMs: claimedAt ? claimedAt.getTime() - job.createdAt.getTime() : null,
        workerMs: claimedAt ? job.updatedAt.getTime() - claimedAt.getTime() : null,
        jobTotalMs: job.updatedAt.getTime() - job.createdAt.getTime() };
    }
    await delay(1_000);
  }
  throw new Error("Fixture readiness timeout");
}

async function trial(index: number) {
  const actor = await prisma.user.findFirstOrThrow({ where: { role: "OWNER", isActive: true, deletedAt: null },
    select: { id: true, role: true, username: true, name: true, jobTitle: true } });
  const code = `BENCH-${Date.now().toString(36)}-${randomBytes(2).toString("hex")}`.toUpperCase();
  const dto = ProjectValidation.BODY.create.parse({ code, name: `Uji sementara waktu folder ${index}`,
    location: "Fixture benchmark sementara", clientName: "Benchmark sementara", startDate: "2026-12-18",
    status: index === 1 ? "PERSIAPAN" : "BERJALAN" });
  const started = performance.now();
  const project = await ProjectService.createProject(actor, dto);
  const createMs = Math.round(performance.now() - started);
  fixtures.push({ id: project.id, code });
  await writeFile(join(directory, "fixtures.json"), JSON.stringify(fixtures, null, 2));
  const timing = await waitUntilReady(project.id);
  const observedTotalMs = Math.round(performance.now() - started);
  await verifyFixture(project.id, code);
  const result = { trial: index, projectId: project.id, code, status: dto.status, createMs, observedTotalMs,
    folders: 1 + PROJECT_PURPOSES.length, actualDriveVerified: true, ...timing };
  results.push(result);
  process.stdout.write(`${JSON.stringify(result)}\n`);
  await writeFile(join(directory, "results.json"), JSON.stringify(results, null, 2));
}

async function main() {
  if (!process.argv.includes("--run-live-fixtures")) throw new Error("Explicit live-fixture flag required");
  await mkdir(directory, { recursive: true });
  if (await prisma.driveStorageJob.count({ where: { status: { not: "DONE" } } })) throw new Error("Existing unfinished jobs; benchmark refused");
  const baseline = { projects: await prisma.project.count(), folders: await prisma.driveFolder.count(),
    jobs: await prisma.driveStorageJob.count(), files: await prisma.storedFile.count() };
  const worker = spawn(process.execPath, ["--require", "tsx/cjs", "src/storage-worker.ts"], { windowsHide: true, stdio: ["ignore", "pipe", "pipe"] });
  let workerLog = "";
  worker.stdout.on("data", data => { workerLog += String(data); });
  worker.stderr.on("data", data => { workerLog += String(data); });
  const exited = new Promise<void>((done, reject) => { worker.once("exit", () => done()); worker.once("error", reject); });
  try {
    for (let index = 1; index <= 3; index++) await trial(index);
  } finally {
    worker.kill();
    await exited;
    await writeFile(join(directory, "worker.log"), workerLog);
    for (const fixture of fixtures) {
      try { cleanup.push(await cleanupFixture(fixture.id, fixture.code)); }
      catch (error) { cleanup.push({ ...fixture, error: error instanceof Error ? error.message : "cleanupFailed" }); }
    }
    const after = { projects: await prisma.project.count(), folders: await prisma.driveFolder.count(),
      jobs: await prisma.driveStorageJob.count(), files: await prisma.storedFile.count() };
    await writeFile(join(directory, "cleanup.json"), JSON.stringify({ baseline, after, cleanup }, null, 2));
    process.stdout.write(`${JSON.stringify({ directory, baseline, after, cleanup })}\n`);
  }
}
void main().catch(() => { process.stderr.write("Benchmark failed; inspect private fixture/results/cleanup evidence\n"); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
