import { randomBytes } from "node:crypto";
import { PayeeType } from "@prisma/client";
import { BUSINESS_TIMEZONE, toBusinessDateString } from "../../core/time/business-date.js";

const MAX_PAYEE_SLUG_LENGTH = 24;

function payeeTypeCode(payeeType: PayeeType): "AGT" | "FRL" {
  return payeeType === PayeeType.FREELANCE ? "FRL" : "AGT";
}

function sanitizePayeeName(value: string): string {
  const slug = value
    .normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^a-zA-Z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, MAX_PAYEE_SLUG_LENGTH)
    .replace(/-+$/g, "")
    .toUpperCase();
  return slug || "PAYEE";
}

function extensionFor(contentType: string): "png" | "jpg" {
  return contentType === "image/png" ? "png" : "jpg";
}

/** Membentuk nama file deterministik untuk bukti pembayaran HR: BP-{AGT|FRL}-{NAMA}-{YYYYMMDD}-{6HEX}.{ext}. */
export function buildPaymentProofFileName(input: {
  payeeType: PayeeType;
  payeeName: string;
  contentType: string;
  now?: Date;
}): string {
  const date = toBusinessDateString(input.now ?? new Date(), BUSINESS_TIMEZONE).replaceAll("-", "");
  const hex = randomBytes(3).toString("hex").toUpperCase();
  return `BP-${payeeTypeCode(input.payeeType)}-${sanitizePayeeName(input.payeeName)}-${date}-${hex}.${extensionFor(input.contentType)}`;
}
