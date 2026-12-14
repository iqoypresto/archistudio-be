import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { readyFile, type ManagerAuditFixture } from "./site-manager-audit-fixture.js";
export async function verifyManagerTransactions(prisma: PrismaClient, f: ManagerAuditFixture) {
  const { SiteManagerSessionRepository: sessions } = await import("../src/shared/site-manager-reports/site-manager-session.repository.js");
  const { SiteManagerSubmitRepository: submit } = await import("../src/shared/site-manager-reports/site-manager-submit.repository.js");
  const { UploadReservationRepository: uploads } = await import("../src/shared/uploads/upload-reservation.repository.js");
  const { UploadCleanerRepository: cleaner } = await import("../src/shared/uploads/upload-cleaner.repository.js");
  const context = { authorId: f.user.id, areaId: f.area.id, type: "URGENT" as const, weekStart: null, eventDate: new Date(f.today) };
  const id = randomUUID(); await sessions.initialize(id, context);
  const reservations = await Promise.allSettled(Array.from({ length: 21 }, () => uploads.reserve({
    requestId: randomUUID(), uploadedById: f.user.id, targetType: "SITE_MANAGER_REPORT", targetId: id, targetQualifier: f.area.id,
    purpose: "SITE_MANAGER_REPORT_PHOTO", driveFolderId: "local-only", fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 100,
    sessionUriCiphertext: null, expiresAt: new Date(Date.now() + 86400000),
  })));
  assert.equal(reservations.filter(r => r.status === "fulfilled").length, 20);
  const rejection = reservations.find(r => r.status === "rejected"); assert.equal(rejection?.status === "rejected" && rejection.reason.code, "INVALID_PHOTO_COUNT");
  await sessions.cancel(id, f.user.id);
  assert.equal(await prisma.storedFile.count({ where: { targetId: id, status: "DELETE_PENDING" } }), 20);
  await prisma.storedFile.update({ where: { id: f.ownedFile.id }, data: { status: "DELETE_PENDING" } });
  const scoped = await cleaner.candidates(new Date(), 100, undefined, id); assert.equal(scoped.length, 20); assert.ok(scoped.every(file => file.id !== f.ownedFile.id));
  await prisma.storedFile.update({ where: { id: f.ownedFile.id }, data: { status: "READY" } });
  const reportId = randomUUID(); await sessions.initialize(reportId, context);
  const file = await readyFile(prisma, f.user.id, reportId, f.area.id);
  const input = { ...context, id: reportId, sessionId: reportId, blocks: [{ type: "paragraph", text: "Atomic report\n\nBukti" }], photos: [{ storedFileId: file.id, caption: "", position: 0 }] };
  const results = await Promise.all([submit.create(input), submit.create(input)]);
  assert.equal(results[0].id, results[1].id); assert.deepEqual(results[0].bodyBlocks, input.blocks); assert.equal(await prisma.siteManagerReport.count({ where: { id: reportId } }), 1);
  await assert.rejects(submit.create({ ...input, blocks: [{ type: "paragraph", text: "Changed payload" }] }), { code: "SM_SUBMISSION_CONFLICT" });
  await assert.rejects(sessions.cancel(reportId, f.user.id), { code: "SM_SESSION_INVALID" });
  assert.equal(await cleaner.claim(file.id, new Date(Date.now() + 2 * 86400000)), null);
  await assert.rejects(sessions.assertUpload(reportId, f.other.id, f.area.id), { code: "SM_SESSION_INVALID" });
  const raceId = randomUUID(); await sessions.initialize(raceId, context);
  const raceFile = await readyFile(prisma, f.user.id, raceId, f.area.id);
  const raced = await Promise.allSettled([submit.create({ ...input, id: raceId, sessionId: raceId, photos: [{ storedFileId: raceFile.id, caption: "", position: 0 }] }), sessions.cancel(raceId, f.user.id)]);
  assert.equal(raced.filter(r => r.status === "fulfilled").length, 1);
  const report = await prisma.siteManagerReport.findUnique({ where: { id: raceId } });
  const after = await prisma.storedFile.findUniqueOrThrow({ where: { id: raceFile.id } });
  assert.equal(after.status, report ? "READY" : "DELETE_PENDING");
  process.stdout.write("PASS PostgreSQL: atomic 20-photo quota; identical concurrent submit; changed-payload conflict; cancel/submit race; cleaner protection; owner isolation\n");
}
