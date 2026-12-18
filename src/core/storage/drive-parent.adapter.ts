import { driveRequest } from "./drive-api.client.js";
import { assertDriveResponse } from "./drive-error.js";

export async function renameDriveFile(id: string, name: string, signal: AbortSignal): Promise<void> {
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(id)}?supportsAllDrives=true&fields=id,name`, {
    method: "PATCH", signal, headers: { "Content-Type": "application/json" }, body: JSON.stringify({ name }),
  });
  await assertDriveResponse(response);
  await response.body?.cancel();
}

export async function moveDriveFile(input: {
  fileId: string; targetFolderId: string; removeParents: string[];
}, signal: AbortSignal): Promise<void> {
  const params = new URLSearchParams({ addParents: input.targetFolderId, supportsAllDrives: "true", fields: "id,parents" });
  if (input.removeParents.length) params.set("removeParents", input.removeParents.join(","));
  // A replay with stale parents is unsafe: caller re-reads metadata before retrying.
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files/${encodeURIComponent(input.fileId)}?${params}`, {
    method: "PATCH", signal,
  }, false);
  await assertDriveResponse(response);
  await response.body?.cancel();
}
