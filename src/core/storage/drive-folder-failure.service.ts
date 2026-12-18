import { ResponseError } from "../errors/response-error.util.js";
import { DriveError } from "./drive-error.js";
import { DriveFolderRepository } from "./drive-folder.repository.js";
import { getDriveFolder, DRIVE_FOLDER_MIME } from "./drive-folder.adapter.js";

/** A failed session init alone is insufficient evidence to block a folder. */
export async function inspectUploadFolderFailure(folderId: string, failure: unknown): Promise<void> {
  if (!(failure instanceof DriveError) || failure.httpStatus !== 404) return;
  const row = await DriveFolderRepository.byDriveId(folderId);
  if (!row) return; // Legacy root sessions have no managed-folder row.
  let unavailable: boolean;
  try {
    const meta = await getDriveFolder(folderId, AbortSignal.timeout(10_000));
    unavailable = !!meta.trashed || meta.mimeType !== DRIVE_FOLDER_MIME || !meta.parents?.includes(row.parentDriveFolderId);
  } catch (error) {
    if (error instanceof DriveError && error.httpStatus === 404) unavailable = true;
    else return; // Network/auth/rate failures are not evidence of a folder mismatch.
  }
  if (unavailable) {
    await DriveFolderRepository.block(row, "folderMissingOrInaccessible");
    throw new ResponseError("STORAGE_UNAVAILABLE", "Folder penyimpanan perlu diperiksa pengelola.");
  }
}
