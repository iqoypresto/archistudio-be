import { Prisma } from "@prisma/client";

/** Filter references in SQL; selecting relations would create additional round trips. */
export function readyReportPhotoWhere(scope: Prisma.StoredFileWhereInput = {}): Prisma.StoredFileWhereInput {
  return { AND: [scope, {
    status: "READY", reportPhoto: null, paymentRecord: null, drawing: null, projectDocument: null,
    commsEntry: null, siteManagerReportPhoto: null, expensePhoto: null, expenseProof: null, agentPayment: null,
  }] };
}

export function hasExactReportPhotos(ids: string[], files: { id: string }[], maximum: number): boolean {
  const expected = new Set(ids);
  const available = new Set(files.map(file => file.id));
  return ids.length > 0 && ids.length <= maximum && expected.size === ids.length &&
    available.size === ids.length && ids.every(id => available.has(id));
}
