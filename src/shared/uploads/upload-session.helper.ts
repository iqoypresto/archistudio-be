import { Prisma, StoredFileStatus, UploadSessionPhotoStatus } from "@prisma/client";

export const DOMAIN_REFERENCE_SELECT = Prisma.validator<Prisma.StoredFileSelect>()({
  reportPhoto: { select: { id: true } },
  paymentRecord: { select: { id: true } },
  drawing: { select: { id: true } },
  projectDocument: { select: { id: true } },
  commsEntry: { select: { id: true } },
  siteManagerReportPhoto: { select: { id: true } },
  expensePhoto: { select: { id: true } },
  expenseProof: { select: { id: true } },
  agentPayment: { select: { id: true } },
});

export function buildExpiredStoredFileWhere(now: Date): Prisma.StoredFileWhereInput {
  return {
    AND: [
      {
        OR: [
          { status: StoredFileStatus.DELETE_PENDING },
          { status: StoredFileStatus.UPLOADING, uploadSession: { is: { expiresAt: { lte: now } } } },
          { status: StoredFileStatus.READY, uploadSession: { is: { expiresAt: { lte: now } } } },
        ],
      },
      {
        OR: [
          { reportUploadSessionPhoto: null },
          { reportUploadSessionPhoto: { is: { status: UploadSessionPhotoStatus.DELETED } } },
        ],
      },
    ],
    reportPhoto: null,
    paymentRecord: null,
    drawing: null,
    projectDocument: null,
    commsEntry: null,
    siteManagerReportPhoto: null,
    expensePhoto: null, expenseProof: null,
    agentPayment: null,
  };
}

export function hasAnyDomainReference(
  file: Prisma.StoredFileGetPayload<{ select: typeof DOMAIN_REFERENCE_SELECT }> | null,
): boolean {
  return Boolean(
    file?.reportPhoto ||
    file?.paymentRecord ||
    file?.drawing ||
    file?.projectDocument ||
    file?.commsEntry ||
    file?.siteManagerReportPhoto ||
    file?.expensePhoto || file?.expenseProof ||
    file?.agentPayment,
  );
}
