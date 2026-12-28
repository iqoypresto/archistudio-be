import { afterEach, describe, expect, it, vi } from "vitest";
import * as driveApi from "../src/core/storage/drive-api.client.js";
import {
  createDriveFolder,
  DRIVE_FOLDER_MIME,
  findManagedDriveFolder,
  generateDriveId,
  getDriveFolder,
} from "../src/core/storage/drive-folder.adapter.js";

afterEach(() => vi.restoreAllMocks());

const jsonResponse = (status: number, body: unknown) => new Response(JSON.stringify(body), { status });
const signal = AbortSignal.timeout(1_000);

describe("Drive folder adapter responses", () => {
  it("generates one Drive ID and rejects empty/error results", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    request.mockResolvedValueOnce(jsonResponse(200, { ids: ["id-1"] }));
    await expect(generateDriveId(signal)).resolves.toBe("id-1");
    expect(request.mock.calls[0]?.[0]).toContain("generateIds?count=1");
    request.mockResolvedValueOnce(jsonResponse(200, { ids: [] }));
    await expect(generateDriveId(signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(jsonResponse(403, { error: { errors: [{ reason: "no access" }] } }));
    await expect(generateDriveId(signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("creates folder metadata, accepts duplicate IDs, and propagates other failures", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    const input = { id: "fixed-id", name: "Project Files", parentId: "parent-id", appProperties: { scopeKey: "PROJECT" } };
    request.mockResolvedValueOnce(new Response(null, { status: 201 }));
    await expect(createDriveFolder(input, signal)).resolves.toBeUndefined();
    expect(JSON.parse(String(request.mock.calls[0]?.[1]?.body))).toEqual({
      id: "fixed-id", name: "Project Files", parents: ["parent-id"], mimeType: DRIVE_FOLDER_MIME, appProperties: { scopeKey: "PROJECT" },
    });
    request.mockResolvedValueOnce(new Response("already exists", { status: 409 }));
    await expect(createDriveFolder(input, signal)).resolves.toBeUndefined();
    request.mockResolvedValueOnce(jsonResponse(403, { error: { errors: [{ reason: "insufficientFilePermissions" }] } }));
    await expect(createDriveFolder(input, signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("loads a folder by encoded ID and rejects failed reads", async () => {
    const folder = { id: "folder", name: "Project Files", mimeType: DRIVE_FOLDER_MIME, parents: ["root"], trashed: false };
    const request = vi.spyOn(driveApi, "driveRequest");
    request.mockResolvedValueOnce(jsonResponse(200, folder));
    await expect(getDriveFolder("folder/1", signal)).resolves.toEqual(folder);
    expect(request.mock.calls[0]?.[0]).toContain("files/folder%2F1?");
    request.mockResolvedValueOnce(jsonResponse(404, { error: { message: "missing" } }));
    await expect(getDriveFolder("missing", signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("finds one managed folder, returns null for none, and blocks ambiguous matches", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    const folder = { id: "managed", name: "Project", mimeType: DRIVE_FOLDER_MIME };
    request.mockResolvedValueOnce(jsonResponse(200, { files: [folder] }));
    await expect(findManagedDriveFolder("root-id", "PROJECT:project:ROOT", signal)).resolves.toEqual(folder);
    const url = new URL(request.mock.calls[0]![0]);
    expect(url.searchParams.get("q")).toContain("key='application' and value='archistudio'");
    expect(url.searchParams.get("q")).toContain("trashed=false");
    expect(url.searchParams.get("q")).toContain("key='rootId' and value='root-id'");
    expect(url.searchParams.get("q")).toContain("key='scopeKey' and value='PROJECT:project:ROOT'");

    request.mockResolvedValueOnce(jsonResponse(200, {}));
    await expect(findManagedDriveFolder("root-id", "scope", signal)).resolves.toBeNull();
    request.mockResolvedValueOnce(jsonResponse(200, { files: [folder, { ...folder, id: "duplicate" }] }));
    await expect(findManagedDriveFolder("root-id", "scope", signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(jsonResponse(200, { files: [folder], nextPageToken: "more" }));
    await expect(findManagedDriveFolder("root-id", "scope", signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    request.mockResolvedValueOnce(jsonResponse(500, { error: { message: "failed" } }));
    await expect(findManagedDriveFolder("root-id", "scope", signal)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("escapes quotes and backslashes in the managed folder query", async () => {
    const request = vi.spyOn(driveApi, "driveRequest").mockResolvedValue(jsonResponse(200, { files: [] }));
    await findManagedDriveFolder("root\\id'", "scope\\key'", signal);
    const query = new URL(request.mock.calls[0]![0]).searchParams.get("q")!;
    expect(query).toContain("root" + "\\\\" + "id" + "\\" + "'");
    expect(query).toContain("scope" + "\\\\" + "key" + "\\" + "'");
  });
  it("never adopts Trash even if returned by a provider mock, and chooses the live match", async () => {
    const request = vi.spyOn(driveApi, "driveRequest");
    const trashed = { id: "trash", name: "Projects", mimeType: DRIVE_FOLDER_MIME, trashed: true };
    request.mockResolvedValueOnce(jsonResponse(200, { files: [trashed] }));
    await expect(findManagedDriveFolder("root", "ROOT_PROJECTS", signal)).resolves.toBeNull();
    const active = { ...trashed, id: "active", trashed: false };
    request.mockResolvedValueOnce(jsonResponse(200, { files: [trashed, active] }));
    await expect(findManagedDriveFolder("root", "ROOT_PROJECTS", signal)).resolves.toEqual(active);
  });
});
