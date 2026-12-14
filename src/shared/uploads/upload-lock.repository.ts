import { readyReportPhotoWhere, hasExactReportPhotos } from "./report-photo-eligibility.js";
import type { AppErrorKey } from "../../core/errors/errors.js";
import { Prisma } from "@prisma/client";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { DOMAIN_REFERENCE_SELECT, hasAnyDomainReference } from "./upload-session.helper.js";

/** Lock order: report parent (if present), then StoredFile IDs in sorted order. */
export async function lockUploadFiles(tx: Prisma.TransactionClient, ids: string[]) {
  if (!ids.length) return;
  await tx.$queryRaw(Prisma.sql`SELECT sm.id FROM site_manager_report_submissions sm
    WHERE EXISTS (SELECT 1 FROM stored_files sf WHERE sf.id IN (${Prisma.join([...new Set(ids)].sort())})
      AND sf.target_type='SITE_MANAGER_REPORT' AND sf.target_id=sm.report_id) ORDER BY sm.id FOR UPDATE`);
  const parents = await tx.reportUploadSessionPhoto.findMany({
    where: { storedFileId: { in: ids } }, select: { sessionId: true },
  });
  for (const id of [...new Set(parents.map((item) => item.sessionId))].sort()) {
    await lockReportUpload(tx, id);
  }
  await tx.$queryRaw(Prisma.sql`SELECT id FROM stored_files
    WHERE id IN (${Prisma.join([...new Set(ids)].sort())}) ORDER BY id FOR UPDATE`);
}

export async function lockReportUpload(tx: Prisma.TransactionClient, id: string) {
  await tx.$queryRaw(Prisma.sql`SELECT id FROM report_upload_sessions WHERE id = ${id} FOR UPDATE`);
}

export async function assertUnlinkedFile(tx: Prisma.TransactionClient, id: string) {
  const file = await tx.storedFile.findUnique({ where: { id }, select: DOMAIN_REFERENCE_SELECT });
  if (hasAnyDomainReference(file)) throw new ResponseError("INVALID_FILE_REFERENCE");
}

export async function assertReadyFiles(tx: Prisma.TransactionClient, ids: string[],
  scope: Prisma.StoredFileWhereInput = {}, invalidCode: AppErrorKey = "INVALID_FILE_REFERENCE") {
  await lockUploadFiles(tx, ids);
  const files = await tx.storedFile.findMany({
    where: readyReportPhotoWhere({ AND: [{ id: { in: ids } }, scope] }), select: { id: true },
  });
  if (!hasExactReportPhotos(ids, files, 20)) throw new ResponseError(invalidCode);
}
