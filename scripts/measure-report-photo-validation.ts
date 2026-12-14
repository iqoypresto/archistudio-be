import { readyReportPhotoWhere } from "../src/shared/uploads/report-photo-eligibility.js";
import { performance } from "node:perf_hooks";
import { prisma } from "../src/core/config/prisma.client.js";
import { assertManagerWrite } from "../src/shared/site-manager-reports/site-manager-write.repository.js";
import { lockManagerSession } from "../src/shared/site-manager-reports/site-manager-session.repository.js";
import { assertReadyFiles, lockUploadFiles } from "../src/shared/uploads/upload-lock.repository.js";
import { DOMAIN_REFERENCE_SELECT } from "../src/shared/uploads/upload-session.helper.js";

/** SELECT-only probe. Takes temporary locks, never creates or updates any record. */
async function main() {
  const reportId = process.argv[2];
  if (!reportId) throw new Error("Pass an existing open SM report-session ID.");
  const session = await prisma.siteManagerReportSubmission.findUniqueOrThrow({ where: { reportId } });
  if (session.status !== "OPEN") throw new Error("Use an OPEN session for this read-only validation probe.");
  const files = await prisma.storedFile.findMany({ where: { targetType: "SITE_MANAGER_REPORT", targetId: reportId,
    uploadedById: session.authorId, status: "READY" }, select: { id: true }, take: 20 });
  if (!files.length) throw new Error("No READY sample files available.");
  const timings = [];
  for (const count of [...new Set([1, Math.min(15, files.length), files.length])]) {
    const ids = files.slice(0, count).map(file => file.id);
    const scope = { purpose: "SITE_MANAGER_REPORT_PHOTO" as const, targetType: "SITE_MANAGER_REPORT" as const,
      targetId: reportId, targetQualifier: session.areaId, uploadedById: session.authorId };
    for (const mode of ["before", "batch"] as const) {
      const start = performance.now();
      await prisma.$transaction(async tx => {
        await assertManagerWrite(tx, session, true); await lockManagerSession(tx, reportId);
        await tx.siteManagerReportSubmission.findUniqueOrThrow({ where: { id: session.id } });
        if (mode === "batch") await assertReadyFiles(tx, ids, scope);
        else {
          await tx.storedFile.count({ where: { ...scope, id: { in: ids } } });
          await lockUploadFiles(tx, ids);
          for (const id of ids) await tx.storedFile.findUnique({ where: { id }, select: { status: true, ...DOMAIN_REFERENCE_SELECT } });
        }
      }, { maxWait: 2000, timeout: 15000 });
      timings.push({ photoCount: count, mode, validationTransactionMs: Math.round(performance.now() - start) });
    }
  }
  const rejections = [];
  for (const [reason, scope] of Object.entries({ owner: { uploadedById: "invalid-author" }, target: { targetId: "invalid-target" },
    area: { targetQualifier: "invalid-area" }, status: { status: "UPLOADING" as const },
    linked: { siteManagerReportPhoto: { isNot: null } } })) {
    const eligible = await prisma.storedFile.findMany({ where: readyReportPhotoWhere({ AND: [{ id: { in: files.map(file => file.id) } }, scope] }), select: { id: true } });
    if (eligible.length) throw new Error(`Eligibility failed to reject ${reason}`);
    rejections.push({ reason, eligibleCount: eligible.length });
  }
  console.log(JSON.stringify({ readOnlyProbe: true, createsOrUpdates: false, note: "Validation phase only; excludes report writes and response reads.", timings, rejections }, null, 2));
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Probe failed"); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
