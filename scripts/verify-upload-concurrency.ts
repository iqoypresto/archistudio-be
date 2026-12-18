import { verifyAssignmentLocks, verifyLongHistory } from "./upload-concurrency-lock-check.js";
import { verifyExpenseProofGuards } from "./expense-proof-guard-check.js";
import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { execFileSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { Pool } from "pg";
import type { PrismaClient } from "@prisma/client";

/** Explicit local test database only. Creates/drops a dedicated random database; never loads operational URLs. */
async function main() {
  const raw = process.env.UPLOAD_TEST_DATABASE_URL;
  if (!raw) throw new Error("Set UPLOAD_TEST_DATABASE_URL to a dedicated localhost database named upload_audit_...");
  const url = new URL(raw);
  assert.ok(["127.0.0.1", "localhost"].includes(url.hostname));
  assert.match(url.pathname, /^\/upload_audit_[a-z0-9_]+$/);
  const database = `upload_audit_${randomUUID().replaceAll("-", "")}`;
  const admin = new Pool({ connectionString: raw, max: 3 });
  let client: PrismaClient | undefined;
  await admin.query(`CREATE DATABASE "${database}"`);
  url.pathname = `/${database}`;
  process.env.DATABASE_URL = url.toString(); process.env.DIRECT_URL = url.toString();
  process.env.NODE_ENV = "test"; process.env.PG_POOL_MAX = "4";
  const scoped = new Pool({ connectionString: url.toString(), max: 4 });
  try {
    const ddl = execFileSync(process.execPath, [require.resolve("prisma/build/index.js"), "migrate", "diff", "--from-empty",
      "--to-schema-datamodel", "prisma/schema.prisma", "--script"], { encoding: "utf8", env: process.env });
    await scoped.query(ddl);
    const migration = readFileSync("prisma/migrations/202612090001_upload_integrity/migration.sql", "utf8");
    await scoped.query(migration.slice(migration.indexOf("CREATE FUNCTION")));
    const expenseProofMigration = readFileSync("prisma/migrations/20261218120000_expense_proofs_integrity/migration.sql", "utf8");
    await scoped.query(expenseProofMigration);
    const { prisma } = await import("../src/core/config/prisma.client.js"); client = prisma;
    await verifyReservations(prisma);
    await verifyAttachCancel(scoped, prisma);
    await verifyExpenseProofGuards(scoped, prisma);
    await verifyAssignmentLocks(scoped, prisma);
    await verifyLongHistory(scoped, prisma);
    process.stdout.write("PASS: actual PostgreSQL slot concurrency, submit/cancel and cross-module file guards\n");
  } finally {
    await client?.$disconnect(); await scoped.end();
    await admin.query(`DROP DATABASE "${database}"`); await admin.end();
  }
}

async function verifyReservations(prisma: PrismaClient) {
  const { UploadReservationRepository } = await import("../src/shared/uploads/upload-reservation.repository.js");
  const { ReportUploadSessionRepository } = await import("../src/shared/reporting/report-upload-session.repository.js");
  const { toBusinessDateString } = await import("../src/core/time/business-date.js");
  const date = toBusinessDateString(new Date());
  const day = new Date(`${date}T00:00:00Z`);
  const user = await prisma.user.create({ data: { name: "Test", username: randomUUID(), phone: randomUUID(), passwordHash: "test-only", role: "SUPERVISOR", jobTitle: "Supervisor" } });
  const project = await prisma.project.create({ data: { code: randomUUID(), name: "Test", location: "Test", clientName: "Test", startDate: day, routineHolidays: [] } });
  const area = await prisma.area.create({ data: { projectId: project.id, code: "A", name: "A" } });
  await prisma.areaAssignment.create({ data: { areaId: area.id, supervisorId: user.id, startDate: day, assignedById: user.id } });
  const parent = await ReportUploadSessionRepository.create({ areaId: area.id, supervisorId: user.id, reportDate: day, expiresAt: new Date(Date.now() + 86400000) });
  const results = await Promise.allSettled(Array.from({ length: 16 }, () => UploadReservationRepository.reserve({
    requestId: randomUUID(), reportSessionId: parent.id, uploadedById: user.id, driveFolderId: "isolated-test",
    targetType: "REPORT_UPLOAD_SESSION", targetId: parent.id, targetQualifier: null, purpose: "REPORT_PHOTO",
    fileName: "test.jpg", mimeType: "image/jpeg", sizeBytes: 100, sessionUriCiphertext: null, expiresAt: parent.expiresAt,
  })));
  assert.equal(results.filter((item) => item.status === "fulfilled").length, 15);
  const rejected = results.filter((item) => item.status === "rejected");
  assert.equal(rejected.length, 1);
  assert.equal((rejected[0] as PromiseRejectedResult).reason.code, "INVALID_PHOTO_COUNT");
  assert.equal(await prisma.reportUploadSessionPhoto.count({ where: { sessionId: parent.id } }), 15);
  const photos = await prisma.reportUploadSessionPhoto.findMany({ where: { sessionId: parent.id }, include: { storedFile: { include: { uploadSession: true } } } });
  await prisma.storedFile.updateMany({ where: { id: { in: photos.map((p) => p.storedFileId) } }, data: { status: "READY", uploadedAt: new Date() } });
  await prisma.driveUploadSession.updateMany({ where: { storedFileId: { in: photos.map((p) => p.storedFileId) } }, data: { status: "COMPLETED", nextOffsetBytes: 100 } });
  const lease = await ReportUploadSessionRepository.claimForFinalizing(parent.id, user.id, new Date()); assert.ok(lease);
  const { UploadSessionRepository } = await import("../src/shared/uploads/upload-session.repository.js");
  const [submission, cancellation] = await Promise.allSettled([
    ReportUploadSessionRepository.finalizeAndCreateReport({ sessionId: parent.id, finalizingAt: lease, report: {
      reportNumber: randomUUID(), areaId: area.id, supervisorId: user.id, reportDate: day, data: { reportType: "WORK" },
      photos: photos.map((p, sortOrder) => ({ storedFileId: p.storedFileId, sortOrder })), submittedAt: new Date(),
      archivedAt: null, isLate: false, signedByName: "Test", signedByTitle: "Supervisor",
    } }), UploadSessionRepository.markCancelled(photos[0]!.storedFile.uploadSession!.id),
  ]);
  assert.equal(submission.status, "fulfilled");
  if (submission.status === "fulfilled") assert.equal(submission.value?.photos.length, 15);
  assert.equal(cancellation.status, "rejected");
  const { ReportWorkItemRepository } = await import("../src/workspaces/fields/supervisor/reports/report-work-item.repository.js");
  const { ReportAreaStatusRepository } = await import("../src/workspaces/fields/supervisor/reports/report-area-status.repository.js");
  assert.equal((await ReportWorkItemRepository.list(user.id, { status: "ALL", page: 1, pageSize: 10 }, new Date())).items.length, 0);
  assert.equal((await ReportAreaStatusRepository.list(user.id, new Date()))[0]?.isTodaySubmitted, true);
}

async function verifyAttachCancel(pool: Pool, prisma: PrismaClient) {
  const project = await prisma.project.findFirstOrThrow(); const user = await prisma.user.findFirstOrThrow();
  for (const attachFirst of [true, false]) {
    const file = await prisma.storedFile.create({ data: { purpose: "DRAWING", targetType: "PROJECT", targetId: project.id,
      uploadedById: user.id, driveFolderId: "test", fileName: "test.jpg", mimeType: "image/jpeg", sizeBytes: 100, status: "READY" } });
    const first = await pool.connect(); const second = await pool.connect();
    try {
      await first.query("BEGIN");
      if (attachFirst) await first.query("INSERT INTO drawings(id, project_id, stored_file_id) VALUES ($1,$2,$3)", [randomUUID(), project.id, file.id]);
      else await first.query("UPDATE stored_files SET status = 'DELETE_PENDING' WHERE id = $1", [file.id]);
      const pending = attachFirst
        ? second.query("UPDATE stored_files SET status = 'DELETE_PENDING' WHERE id = $1", [file.id])
        : second.query("INSERT INTO drawings(id, project_id, stored_file_id) VALUES ($1,$2,$3)", [randomUUID(), project.id, file.id]);
      // Attach rejection handler immediately: no unhandled rejection while releasing the first transaction.
      const result = pending.then(() => null, (error: unknown) => error);
      await first.query("COMMIT");
      assert.ok(await result, "The losing mutation must be rejected by the database guard");
      const after = await prisma.storedFile.findUniqueOrThrow({ where: { id: file.id } });
      assert.equal(after.status, attachFirst ? "READY" : "DELETE_PENDING");
      if (!attachFirst) {
        const rejected = await prisma.drawing.create({ data: { projectId: project.id, storedFileId: file.id } }).then(() => null, (error: unknown) => error);
        assert.ok(rejected);
        const { mapStoredFileGuardError } = await import("../src/core/errors/stored-file-guard-error.js");
        assert.equal(mapStoredFileGuardError(rejected)?.code, "INVALID_FILE_REFERENCE");
        process.stdout.write(`Guard error through Prisma: ${rejected instanceof Error ? rejected.constructor.name : "unknown"} ${(rejected as { code?: string }).code ?? ""}\n`);
      }
    } finally { first.release(); second.release(); }
  }
}

main().catch((error: unknown) => { process.stderr.write(`${error instanceof Error ? error.message : "Test failed"}\n`); process.exitCode = 1; });
