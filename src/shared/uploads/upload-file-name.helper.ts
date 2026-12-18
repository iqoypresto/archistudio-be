import { randomBytes } from "node:crypto";
import type { PayeeType, StoragePurpose } from "@prisma/client";
import { toBusinessDateString } from "../../core/time/business-date.js";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "Mei", "Jun", "Jul", "Agu", "Sep", "Okt", "Nov", "Des"];
export function sanitizeLabel(value: string, max = 80): string {
  const clean = value.normalize("NFC").replace(/[<>:"/\\|?*\p{Cc}\p{Cf}]/gu, " ").replace(/\s+/g, " ").trim().replace(/[. ]+$/g, "");
  const label = /^(con|prn|aux|nul|com[1-9]|lpt[1-9])(\.|$)/i.test(clean) ? `File ${clean}` : clean;
  return Array.from(label || "File").slice(0, max).join("").replace(/[. ]+$/g, "") || "File";
}

export function readableDate(value: string): string {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  const date = new Date(`${value}T00:00:00Z`);
  if (!match || !MONTHS[Number(match[2]) - 1] || !Number.isFinite(date.getTime()) || date.toISOString().slice(0, 10) !== value) {
    throw new Error("Invalid business date for filename");
  }
  return `${Number(match[3])} ${MONTHS[Number(match[2]) - 1]} ${match[1]}`;
}

export function imageExtension(contentType: string): string {
  return ({ "image/png": "png", "image/heic": "heic", "image/heif": "heif", "image/webp": "webp" } as Record<string, string>)[contentType] ?? "jpg";
}

export function namedFile(parts: string[], extension: string, suffix = randomBytes(3).toString("hex").toUpperCase()): string {
  const end = `${suffix ? ` - ${suffix}` : ""}.${extension}`;
  const label = sanitizeLabel(parts.filter(Boolean).join(" - "), 160 - end.length);
  return `${label}${end}`;
}

export interface UploadStorageContext {
  projectId?: string; projectCode?: string; areaCode?: string; reportDate?: string;
  photoOrder?: number; reportKind?: "SPV" | "SM_WEEKLY" | "SM_URGENT";
  payeeType?: PayeeType; payeeName?: string; expenseDate?: string; documentType?: string;
}

export function buildContextFileName(purpose: StoragePurpose, storage: UploadStorageContext,
  file: { fileName: string; contentType: string }, now = new Date(), suffix?: string): string {
  const original = file.fileName.replace(/\.[^.]*$/, "");
  const extension = file.contentType.startsWith("image/") ? imageExtension(file.contentType) :
    ({ "application/pdf": "pdf", "application/msword": "doc", "application/vnd.openxmlformats-officedocument.wordprocessingml.document": "docx",
      "application/vnd.ms-excel": "xls", "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx" } as Record<string, string>)[file.contentType] ?? "bin";
  if (purpose === "PAYMENT_PROOF") return namedFile(["Bukti Bayar", storage.payeeType === "AGENT" ? "Agent" : "Freelance",
    storage.payeeName && /[\p{L}\p{N}]/u.test(storage.payeeName) ? storage.payeeName : "Penerima", `Unggah ${readableDate(toBusinessDateString(now))}`], extension, suffix);
  if (purpose === "REPORT_PHOTO" || purpose === "SITE_MANAGER_REPORT_PHOTO") return reportFileName(storage, extension, suffix);
  const labels: Partial<Record<StoragePurpose, string>> = { EXPENSE_PROOF: "Bukti Pengeluaran", DRAWING: "Drawing",
    PROJECT_DOCUMENT: ({ QUOTATION: "Quotation", INVOICE: "Invoice", BAST: "BAST" } as Record<string, string>)[storage.documentType ?? ""] ?? storage.documentType ?? "Dokumen", COMMS_ATTACHMENT: "Comms" };
  return namedFile([storage.expenseDate ? readableDate(storage.expenseDate) : "", storage.projectCode ?? "Project",
    labels[purpose] ?? "File", original], extension, suffix);
}

function reportFileName(context: UploadStorageContext, extension: string, suffix?: string): string {
  const date = context.reportDate ? `${context.reportKind === "SM_WEEKLY" ? "Minggu " : ""}${readableDate(context.reportDate)}` : "";
  const label = context.reportKind === "SM_URGENT" ? "Laporan SM Mendesak" : context.reportKind === "SM_WEEKLY" ? "Laporan SM" : "Laporan SPV";
  return namedFile([date, context.projectCode ?? "Project", `Area ${context.areaCode ?? ""}`, label,
    context.photoOrder ? `Foto ${String(context.photoOrder).padStart(2, "0")}` : "Foto Tambahan"], extension, suffix);
}
