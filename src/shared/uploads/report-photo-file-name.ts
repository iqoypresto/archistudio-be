import { buildContextFileName } from "./upload-file-name.helper.js";

export function buildReportPhotoFileName(input: {
  projectCode: string; areaCode: string; reportDate: string; photoOrder: number;
  contentType: string; reportKind?: "SPV" | "SM_WEEKLY" | "SM_URGENT";
}): string {
  return buildContextFileName(input.reportKind?.startsWith("SM") ? "SITE_MANAGER_REPORT_PHOTO" : "REPORT_PHOTO", input,
    { fileName: "photo", contentType: input.contentType });
}
