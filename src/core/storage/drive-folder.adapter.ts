import { ResponseError } from "../errors/response-error.util.js";
import { driveRequest } from "./drive-api.client.js";
import { assertDriveResponse, DriveFolderBlockedError } from "./drive-error.js";

export const DRIVE_FOLDER_MIME = "application/vnd.google-apps.folder";
export interface DriveFolderMetadata {
  id: string;
  name: string;
  mimeType: string;
  parents?: string[];
  trashed?: boolean;
  appProperties?: Record<string, string>;
  capabilities?: { canAddChildren?: boolean };
}

export async function generateDriveId(signal: AbortSignal): Promise<string> {
  const response = await driveRequest("https://www.googleapis.com/drive/v3/files/generateIds?count=1&space=drive&type=files", { signal });
  await assertDriveResponse(response);
  const data = await response.json() as { ids?: string[] };
  if (!data.ids?.[0]) throw new ResponseError("STORAGE_UNAVAILABLE");
  return data.ids[0];
}

export async function createDriveFolder(input: {
  id: string; name: string; parentId: string; appProperties: Record<string, string>;
}, signal: AbortSignal): Promise<void> {
  const response = await driveRequest("https://www.googleapis.com/drive/v3/files?supportsAllDrives=true&fields=id", {
    method: "POST", signal, headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ id: input.id, name: input.name, parents: [input.parentId],
      mimeType: DRIVE_FOLDER_MIME, appProperties: input.appProperties }),
  });
  if (response.status === 409) { await response.body?.cancel(); return; }
  await assertDriveResponse(response);
  await response.body?.cancel();
}

export async function getDriveFolder(id: string, signal: AbortSignal): Promise<DriveFolderMetadata> {
  const params = new URLSearchParams({ supportsAllDrives: "true", fields: "id,name,mimeType,parents,trashed,appProperties,capabilities(canAddChildren)" });
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?${params}`, { signal });
  await assertDriveResponse(response);
  return await response.json() as DriveFolderMetadata;
}

/** Only used for a missing DB record, never on the normal upload or READY path. */
export async function findManagedDriveFolder(root: string, scope: string, signal: AbortSignal): Promise<DriveFolderMetadata | null> {
  const literal = (value: string) => value.replace(/\\/g, "\\\\").replace(/'/g, "\\'");
  const q = `trashed=false and mimeType='${DRIVE_FOLDER_MIME}' and ` +
    `appProperties has { key='application' and value='archistudio' } and ` +
    `appProperties has { key='rootId' and value='${literal(root)}' } and ` +
    `appProperties has { key='scopeKey' and value='${literal(scope)}' }`;
  const params = new URLSearchParams({ q, spaces: "drive", pageSize: "2", supportsAllDrives: "true", includeItemsFromAllDrives: "true",
    fields: "nextPageToken,files(id,name,mimeType,parents,trashed,appProperties)" });
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files?${params}`, { signal });
  await assertDriveResponse(response);
  const data = await response.json() as { files?: DriveFolderMetadata[]; nextPageToken?: string };
  const active = (data.files ?? []).filter(file => !file.trashed);
  if (active.length > 1 || data.nextPageToken) throw new DriveFolderBlockedError("duplicateManagedFolders");
  return active[0] ?? null;
}
