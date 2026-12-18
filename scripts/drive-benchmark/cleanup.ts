import { prisma } from "../../src/core/config/prisma.client.js";
import { DriveFolderRepository } from "../../src/core/storage/drive-folder.repository.js";
import { getDriveFolder, DRIVE_FOLDER_MIME } from "../../src/core/storage/drive-folder.adapter.js";
import { driveRequest } from "../../src/core/storage/drive-api.client.js";
import { assertDriveResponse } from "../../src/core/storage/drive-error.js";
import { storageRootId, projectFolderScope } from "../../src/core/storage/drive-folder.constants.js";

async function children(id: string) {
  const params = new URLSearchParams({ q: `'${id}' in parents and trashed=false`, pageSize: "100",
    fields: "nextPageToken,files(id)", supportsAllDrives: "true", includeItemsFromAllDrives: "true" });
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files?${params}`, { signal: AbortSignal.timeout(20_000) });
  await assertDriveResponse(response);
  const data = await response.json() as { files?: { id: string }[]; nextPageToken?: string };
  if (data.nextPageToken) throw new Error("Unexpected fixture contents; cleanup refused");
  return data.files ?? [];
}

export async function verifyFixture(id: string, code: string) {
  const root = storageRootId();
  const rows = await DriveFolderRepository.projectRows(root, id);
  const projectRoot = rows.find(row => row.scopeKey === projectFolderScope(id, "ROOT"));
  const projects = await DriveFolderRepository.find(root, "ROOT_PROJECTS");
  if (!projectRoot || !projects || !projectRoot.folderName.includes(`[${code}]`) ||
    projectRoot.parentDriveFolderId !== projects.driveFolderId) throw new Error("Fixture identity mismatch");
  for (const row of rows) {
    const meta = await getDriveFolder(row.driveFolderId, AbortSignal.timeout(20_000));
    if (meta.trashed || meta.mimeType !== DRIVE_FOLDER_MIME || meta.name !== row.folderName ||
      meta.parents?.length !== 1 || meta.parents[0] !== row.parentDriveFolderId ||
      meta.appProperties?.application !== "archistudio" || meta.appProperties.rootId !== root ||
      meta.appProperties.scopeKey !== row.scopeKey) throw new Error("Fixture Drive verification failed");
  }
  return { rows, projectRoot };
}

export async function cleanupFixture(id: string, code: string) {
  if (!/^BENCH-[A-Z0-9-]+$/.test(code)) throw new Error("Not a benchmark fixture");
  const project = await prisma.project.findUnique({ where: { id }, include: { _count: {
    select: { areas: true, drawings: true, documents: true, commsEntries: true, expenses: true },
  } } });
  const files = await prisma.storedFile.count({ where: { OR: [{ targetId: id }, { targetQualifier: id }] } });
  if (!project || project.code !== code || files || Object.values(project._count).some(Boolean)) {
    throw new Error("Fixture acquired business data; cleanup refused");
  }
  const { rows, projectRoot } = await verifyFixture(id, code);
  const registered = new Set(rows.filter(row => row.id !== projectRoot.id).map(row => row.driveFolderId));
  const actual = await children(projectRoot.driveFolderId);
  if (actual.length !== registered.size || actual.some(row => !registered.has(row.id))) throw new Error("Unexpected fixture child");
  for (const child of registered) if ((await children(child)).length) throw new Error("Fixture folder not empty");
  const response = await driveRequest(`https://www.googleapis.com/drive/v3/files/${projectRoot.driveFolderId}?supportsAllDrives=true`, {
    method: "PATCH", signal: AbortSignal.timeout(20_000), headers: { "Content-Type": "application/json" }, body: JSON.stringify({ trashed: true }),
  });
  await assertDriveResponse(response);
  await response.body?.cancel();
  await prisma.$transaction(async tx => {
    await tx.driveFolder.deleteMany({ where: { projectId: id } });
    await tx.driveStorageJob.deleteMany({ where: { projectId: id } });
    await tx.project.delete({ where: { id, code } });
  });
  return { projectId: id, code, projectDeleted: true, driveRootTrashed: projectRoot.driveFolderId, folders: rows.length };
}
