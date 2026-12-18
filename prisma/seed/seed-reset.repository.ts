import { Prisma } from "@prisma/client";

/** All application tables only. Never touches Supabase-owned schemas or migration history. */
export async function resetSeedTables(tx: Prisma.TransactionClient) {
  await tx.$executeRaw(Prisma.sql`DELETE FROM drive_storage_jobs`);
  await tx.$executeRaw(Prisma.sql`DELETE FROM drive_folders`);
  await tx.siteManagerReportSubmission.deleteMany();
  await tx.siteManagerReportPhoto.deleteMany();
  await tx.siteManagerReport.deleteMany();
  await tx.reportPhoto.deleteMany();
  await tx.dailyReport.deleteMany();
  await tx.reportUploadSessionPhoto.deleteMany();
  await tx.reportUploadSession.deleteMany();
  await tx.expenseProof.deleteMany();
  await tx.expense.deleteMany();
  await tx.agentPaymentIdempotencyRecord.deleteMany();
  await tx.agentPayment.deleteMany();
  await tx.agentContract.deleteMany();
  await tx.agentOwnerNote.deleteMany();
  await tx.paymentIdempotencyRecord.deleteMany();
  await tx.paymentRecord.deleteMany();
  await tx.externalPayee.deleteMany();
  await tx.drawing.deleteMany();
  await tx.projectDocument.deleteMany();
  await tx.commsEntry.deleteMany();
  await tx.uploadImageResult.deleteMany();
  await tx.driveUploadSession.deleteMany();
  await tx.storedFile.deleteMany();
  await tx.areaAssignment.deleteMany();
  await tx.siteManagerAssignment.deleteMany();
  await tx.area.deleteMany();
  await tx.project.deleteMany();
  await tx.refreshToken.deleteMany();
  await tx.user.deleteMany();
  await tx.rateLimitBucket.deleteMany();
  await tx.runtimeLease.deleteMany();
  await tx.pdfArtifact.deleteMany();
}
