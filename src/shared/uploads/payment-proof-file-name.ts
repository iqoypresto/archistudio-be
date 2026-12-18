import type { PayeeType } from "@prisma/client";
import { buildContextFileName } from "./upload-file-name.helper.js";

/** Upload date is labelled Unggah, never presented as paidAt. */
export function buildPaymentProofFileName(input: {
  payeeType: PayeeType; payeeName: string; contentType: string; now?: Date;
}): string {
  return buildContextFileName("PAYMENT_PROOF", input, { fileName: "bukti", contentType: input.contentType }, input.now);
}
