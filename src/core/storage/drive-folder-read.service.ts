import type { PayeeType, StoragePurpose } from "@prisma/client";
import { ResponseError } from "../errors/response-error.util.js";
import { DriveFolderRepository, type FolderRow } from "./drive-folder.repository.js";
import { PROJECT_PURPOSES, projectFolderScope, storageRootId, type ProjectPurpose } from "./drive-folder.constants.js";

function ready(row: FolderRow | null): string {
  if (row?.status === "BLOCKED") throw new ResponseError("STORAGE_UNAVAILABLE", "Folder penyimpanan perlu diperiksa pengelola.");
  if (row?.status !== "READY") throw new ResponseError("CONFLICT", "Penyimpanan project sedang disiapkan. Silakan coba beberapa saat lagi.");
  return row.driveFolderId;
}

/** DB-only read: no ensure, folder creation, HTTP, or root fallback on upload. */
export class DriveFolderReadService {
  static async upload(input: { purpose: StoragePurpose; projectId?: string; payeeType?: PayeeType }) {
    const root = storageRootId();
    if (input.purpose === "PAYMENT_PROOF") {
      if (!input.payeeType) throw new ResponseError("INVALID_FILE_REFERENCE");
      return ready(await DriveFolderRepository.find(root, input.payeeType === "AGENT" ? "HR_AGENT" : "HR_FREELANCE"));
    }
    if (!input.projectId || !PROJECT_PURPOSES.includes(input.purpose as ProjectPurpose)) throw new ResponseError("INVALID_FILE_REFERENCE");
    const rows = await DriveFolderRepository.projectRows(root, input.projectId);
    for (const purpose of ["ROOT", ...PROJECT_PURPOSES] as const) {
      ready(rows.find(row => row.scopeKey === projectFolderScope(input.projectId!, purpose)) ?? null);
    }
    return ready(rows.find(row => row.scopeKey === projectFolderScope(input.projectId!, input.purpose as ProjectPurpose)) ?? null);
  }
  static async pdfCache() {
    return ready(await DriveFolderRepository.find(storageRootId(), "PDF_CACHE"));
  }
}
