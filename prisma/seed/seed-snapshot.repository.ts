import { Prisma } from "@prisma/client";
import { prisma } from "../../src/core/config/prisma.client.js";

export async function readSeedSnapshot(tx: Prisma.TransactionClient) {
  const [users, projects, areas, assignments, managerAssignments, dailyReports, managerReports,
    expenses, files, refreshTokens, submissions] = await Promise.all([
    tx.user.findMany({ orderBy: { id: "asc" } }),
    tx.project.findMany({ orderBy: { id: "asc" } }),
    tx.area.findMany({ orderBy: { id: "asc" } }),
    tx.areaAssignment.findMany({ orderBy: { id: "asc" } }),
    tx.siteManagerAssignment.findMany({ orderBy: { id: "asc" } }),
    tx.dailyReport.findMany({ orderBy: { id: "asc" } }),
    tx.siteManagerReport.findMany({ include: { photos: true }, orderBy: { id: "asc" } }),
    tx.expense.findMany({ include: { proofs: true }, orderBy: { id: "asc" } }),
    tx.storedFile.findMany({ orderBy: { id: "asc" } }),
    tx.refreshToken.findMany({ orderBy: { id: "asc" } }),
    tx.siteManagerReportSubmission.findMany({ orderBy: { id: "asc" } }),
  ]);
  const [reportPhotos, managerPhotos, expenseProofs, uploadSessions, uploadPhotos, driveSessions, imageResults,
    payees, payments, paymentKeys, contracts, agentPayments, agentKeys, ownerNotes, drawings, documents,
    comms, rateLimits, leases, pdfArtifacts] = await Promise.all([
    tx.reportPhoto.findMany({ orderBy: { id: "asc" } }), tx.siteManagerReportPhoto.findMany({ orderBy: { id: "asc" } }),
    tx.expenseProof.findMany({ orderBy: { id: "asc" } }), tx.reportUploadSession.findMany({ orderBy: { id: "asc" } }),
    tx.reportUploadSessionPhoto.findMany({ orderBy: { id: "asc" } }), tx.driveUploadSession.findMany({ orderBy: { id: "asc" } }),
    tx.uploadImageResult.findMany({ orderBy: { storedFileId: "asc" } }), tx.externalPayee.findMany({ orderBy: { id: "asc" } }),
    tx.paymentRecord.findMany({ orderBy: { id: "asc" } }), tx.paymentIdempotencyRecord.findMany({ orderBy: [{ actorId: "asc" }, { idempotencyKey: "asc" }] }),
    tx.agentContract.findMany({ orderBy: { id: "asc" } }), tx.agentPayment.findMany({ orderBy: { id: "asc" } }),
    tx.agentPaymentIdempotencyRecord.findMany({ orderBy: [{ actorId: "asc" }, { idempotencyKey: "asc" }] }),
    tx.agentOwnerNote.findMany({ orderBy: { id: "asc" } }), tx.drawing.findMany({ orderBy: { id: "asc" } }),
    tx.projectDocument.findMany({ orderBy: { id: "asc" } }), tx.commsEntry.findMany({ orderBy: { id: "asc" } }),
    tx.rateLimitBucket.findMany({ orderBy: { bucketKey: "asc" } }), tx.runtimeLease.findMany({ orderBy: { key: "asc" } }),
    tx.pdfArtifact.findMany({ orderBy: { key: "asc" } }),
  ]);
  return { users, projects, areas, assignments, managerAssignments, dailyReports,
    managerReports, expenses, files, refreshTokens, submissions, reportPhotos, managerPhotos,
    expenseProofs, uploadSessions, uploadPhotos, driveSessions, imageResults, payees, payments,
    paymentKeys, contracts, agentPayments, agentKeys, ownerNotes, drawings, documents, comms, rateLimits, leases, pdfArtifacts };
}

export type SeedSnapshot = Awaited<ReturnType<typeof readSeedSnapshot>>;
export function seedSnapshot() {
  return prisma.$transaction(readSeedSnapshot, { isolationLevel: Prisma.TransactionIsolationLevel.RepeatableRead,
    timeout: 20_000, maxWait: 5_000 });
}
