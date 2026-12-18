import { StoragePurpose } from "@prisma/client";
import { env } from "../config/env.config.js";
import { ResponseError } from "../errors/response-error.util.js";

export const PROJECT_FOLDER_NAMES = {
  REPORT_PHOTO: "01-Laporan-Harian-SPV",
  SITE_MANAGER_REPORT_PHOTO: "02-Laporan-Site-Manager",
  EXPENSE_PROOF: "03-Pengeluaran-Lapangan",
  DRAWING: "04-Drawings",
  PROJECT_DOCUMENT: "05-Dokumen-Keluar",
  COMMS_ATTACHMENT: "06-Comms",
} as const satisfies Partial<Record<StoragePurpose, string>>;
export type ProjectPurpose = keyof typeof PROJECT_FOLDER_NAMES;
export const PROJECT_PURPOSES = Object.keys(PROJECT_FOLDER_NAMES) as ProjectPurpose[];

export function storageRootId(): string {
  const id = env.GOOGLE_DRIVE_FOLDER_ID;
  if (!id || id === "root" || !/^[A-Za-z0-9_-]+$/.test(id)) throw new ResponseError("STORAGE_UNAVAILABLE", "Root penyimpanan aplikasi perlu diperiksa pengelola.");
  return id;
}

export function projectFolderScope(projectId: string, purpose: ProjectPurpose | "ROOT"): string {
  return `PROJECT:${projectId}:${purpose}`;
}

export function folderProperties(root: string, scope: string): Record<string, string> {
  return { application: "archistudio", layoutVersion: "1", rootId: root, scopeKey: scope };
}
