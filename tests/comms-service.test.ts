import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { CommsDirection, ProjectStatus, Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { CommsRepository } from "../src/shared/projects/comms.repository.js";
import { CommsService } from "../src/workspaces/office/projects/comms.service.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { StoredFileRepository } from "../src/shared/files/stored-file.repository.js";
import { StoredFileService } from "../src/shared/files/stored-file.service.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import { UploadService } from "../src/shared/uploads/upload.service.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { mockProjectAccessMeta } from "./helpers/project-access-meta.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

interface ApiEnvelope<T = unknown> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

const PROJ_ID = "11111111-1111-4111-8111-111111111111";
const FILE_ID = "33333333-3333-4333-8333-333333333333";
const now = new Date("2026-11-20T00:00:00.000Z");
const ownerActor: AuthenticatedUser = { id: "u-owner", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const adminActor: AuthenticatedUser = { id: "u-admin", role: Role.ADMIN, username: "admin", name: "Admin", jobTitle: "Admin" };
const smActor: AuthenticatedUser = { id: "u-sm", role: Role.SITE_MANAGER, username: "sm", name: "Site Manager", jobTitle: "Site Manager" };
const supActor: AuthenticatedUser = { id: "u-sup", role: Role.SUPERVISOR, username: "sup", name: "Sup", jobTitle: "Supervisor" };

const makeToken = (actor: AuthenticatedUser) =>
  signAccessToken({ sid: "a".repeat(64), sub: actor.id, role: actor.role, username: actor.username, name: actor.name, jobTitle: actor.jobTitle });

const makeProject = (status: ProjectStatus = ProjectStatus.BERJALAN, archivedAt: Date | null = null) => ({
  id: PROJ_ID,
  code: "VLA01",
  name: "Villa Ubud",
  location: "Ubud",
  clientName: "PT Graha",
  startDate: now,
  endDate: null,
  status,
  timezone: "Asia/Makassar",
  routineHolidays: [0],
  siteManagerId: smActor.id,
  completedAt: null,
  archivedAt,
  createdAt: now,
  updatedAt: now,
  areas: [],
});

const makeRawEntry = (creator: AuthenticatedUser = ownerActor, overrides: Partial<{ id: string; direction: CommsDirection }> = {}) => ({
  id: overrides.id ?? "comms-1",
  projectId: PROJ_ID,
  direction: overrides.direction ?? CommsDirection.INBOUND,
  entryDate: now,
  subject: "Konfirmasi Revisi Fasad",
  note: "Disetujui client via email",
  attachmentStoredFileId: FILE_ID,
  attachment: {
    fileName: "MoM-Revisi.pdf",
    mimeType: "application/pdf",
    sizeBytes: 120_000,
    uploadedAt: now,
  },
  createdById: creator.id,
  updatedById: null,
  createdBy: { id: creator.id, name: creator.name, role: creator.role },
  updatedBy: null,
  createdAt: now,
  updatedAt: now,
});

describe("TASK-20 & REV-03 Comms In & Out Project — 4 Role, Audit Trail & Edit Guard (US-20, AC-20.1, BR-35)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockProjectAccessMeta({ id: PROJ_ID, timezone: "Asia/Makassar" });
  });

  it("[AC-20.1 / BR-35] OWNER membuat, membaca (+ attachmentContentPath & createdBy), dan mengubah catatan Comms", async () => {
    const rawEntry = makeRawEntry(ownerActor);

    mockProjectAccessMeta({ id: PROJ_ID, timezone: "Asia/Makassar" });
    vi.spyOn(StoredFileService, "assertAttachable").mockResolvedValue();
    vi.spyOn(CommsRepository, "create").mockResolvedValue(rawEntry);

    const createRes = await invokeApp<ApiEnvelope<{ attachmentContentPath: string; createdBy: { id: string } }>>(app, {
      method: "POST",
      path: `/api/v1/office/projects/${PROJ_ID}/comms`,
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(ownerActor)}` },
      body: {
        entryDate: "2026-11-20",
        direction: "INBOUND",
        subject: "Konfirmasi Revisi Fasad",
        note: "Disetujui client via email",
        attachment: { storedFileId: FILE_ID },
      },
    });
    expect(createRes.status).toBe(201);
    expect(createRes.body.data?.attachmentContentPath).toBe(`/files/${FILE_ID}/content`);
    expect(createRes.body.data?.createdBy.id).toBe(ownerActor.id);

    vi.spyOn(CommsRepository, "findManyByProject").mockResolvedValue([rawEntry]);
    const listRes = await invokeApp<ApiEnvelope<Array<{ attachmentContentPath: string; attachmentUploadedAt: string }>>>(app, {
      method: "GET",
      path: `/api/v1/office/projects/${PROJ_ID}/comms?direction=INBOUND&dateFrom=2026-11-01&dateTo=2026-11-30`,
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(ownerActor)}` },
    });
    expect(listRes.status).toBe(200);
    expect(listRes.body.data?.[0]?.attachmentContentPath).toBe(`/files/${FILE_ID}/content`);
    expect(listRes.body.data?.[0]?.attachmentUploadedAt).toBe(now.toISOString());

    vi.spyOn(CommsRepository, "findByIdWithProject").mockResolvedValue({
      ...rawEntry,
      project: { status: ProjectStatus.BERJALAN, archivedAt: null, deletedAt: null },
    });
    vi.spyOn(CommsRepository, "update").mockResolvedValue({ ...rawEntry, direction: CommsDirection.OUTBOUND });
    const patchRes = await invokeApp<ApiEnvelope<{ direction: string }>>(app, {
      method: "PATCH",
      path: "/api/v1/office/comms/comms-1",
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(ownerActor)}` },
      body: { direction: "OUTBOUND" },
    });
    expect(patchRes.status).toBe(200);
    expect(patchRes.body.data?.direction).toBe("OUTBOUND");
  });

  it("[AC-20.1 / BR-35] Menolak lampiran non-PDF/Word/Excel (400), > 5 MB (413), dan referensi file invalid (400)", async () => {
    mockProjectAccessMeta({ id: PROJ_ID, timezone: "Asia/Makassar" });
    vi.spyOn(UploadRepository, "projectAcceptsFiles").mockResolvedValue(true);

    await expect(
      UploadService.createSession(
        {
          purpose: "comms-attachment",
          projectId: PROJ_ID,
          file: { fileName: "a.png", contentType: "image/png", fileSizeBytes: 1000 },
        },
        ownerActor,
      ),
    ).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE", statusCode: 400 });

    await expect(
      UploadService.createSession(
        {
          purpose: "comms-attachment",
          projectId: PROJ_ID,
          file: { fileName: "big.pdf", contentType: "application/pdf", fileSizeBytes: 6 * 1024 * 1024 },
        },
        ownerActor,
      ),
    ).rejects.toMatchObject({ code: "FILE_TOO_LARGE", statusCode: 413 });

    vi.spyOn(StoredFileRepository, "findById").mockResolvedValue(null);
    await expect(
      CommsService.createEntry(ownerActor, PROJ_ID, {
        entryDate: "2026-11-20",
        direction: CommsDirection.OUTBOUND,
        subject: "Surat",
        attachment: { storedFileId: FILE_ID },
      }),
    ).rejects.toMatchObject({ code: "INVALID_FILE_REFERENCE", statusCode: 400 });
  });

  it("semua role dapat membaca Comms; hanya OWNER dan ADMIN dapat membuat atau mengubah", async () => {
    const smEntry = makeRawEntry(smActor, { id: "comms-sm" });
    mockProjectAccessMeta({ id: PROJ_ID, timezone: "Asia/Makassar" });
    vi.spyOn(CommsRepository, "findManyByProject").mockResolvedValue([smEntry]);
    vi.spyOn(CommsRepository, "create").mockResolvedValue(smEntry);

    for (const actor of [ownerActor, adminActor, smActor, supActor]) {
      const read = await invokeApp<ApiEnvelope>(app, {
        method: "GET",
        path: `/api/v1/${actor.role === Role.SITE_MANAGER ? "fields/site-manager" : actor.role === Role.SUPERVISOR ? "fields/supervisor" : "office"}/projects/${PROJ_ID}/comms`,
        headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(actor)}` },
      });
      expect(read.status, `${actor.role} dapat membaca Comms`).toBe(200);
    }

    const adminCreate = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: `/api/v1/office/projects/${PROJ_ID}/comms`,
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(adminActor)}` },
      body: { entryDate: "2026-11-20", direction: "OUTBOUND", subject: "Koordinasi Logistik" },
    });
    expect(adminCreate.status).toBe(201);

    const smCreate = await invokeApp<ApiEnvelope>(app, {
        method: "POST",
        path: `/api/v1/office/projects/${PROJ_ID}/comms`,
        headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(smActor)}` },
        body: { entryDate: "2026-11-20", direction: "OUTBOUND", subject: "Tidak diizinkan" },
      });
    const supCreate = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: `/api/v1/office/projects/${PROJ_ID}/comms`,
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(supActor)}` },
      body: { entryDate: "2026-11-20", direction: "OUTBOUND", subject: "Tidak diizinkan" },
    });
    expect([smCreate.status, supCreate.status]).toEqual([403, 403]);

    vi.spyOn(CommsRepository, "findByIdWithProject").mockResolvedValue({
      ...smEntry,
      project: { status: ProjectStatus.BERJALAN, archivedAt: null, deletedAt: null },
    });
    vi.spyOn(CommsRepository, "update").mockResolvedValue(smEntry);

    const smEditOwn = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/comms/comms-sm",
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(smActor)}` },
      body: { subject: "Update Site Manager" },
    });
    const supEdit = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/comms/comms-sm",
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(supActor)}` },
      body: { subject: "Update Supervisor" },
    });
    const adminEditForeign = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/comms/comms-sm",
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(adminActor)}` },
      body: { subject: "Update Admin" },
    });
    const ownerEdit = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/comms/comms-sm",
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(ownerActor)}` },
      body: { subject: "Update Owner" },
    });
    const adminEntry = makeRawEntry(adminActor, { id: "comms-admin" });
    vi.spyOn(CommsRepository, "findByIdWithProject").mockResolvedValueOnce({
      ...adminEntry,
      project: { status: ProjectStatus.BERJALAN, archivedAt: null, deletedAt: null },
    });
    vi.spyOn(CommsRepository, "update").mockResolvedValueOnce(adminEntry);
    const adminEditOwn = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/comms/comms-admin",
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(adminActor)}` },
      body: { subject: "Update Admin Own" },
    });
    expect([smEditOwn.status, supEdit.status, adminEditForeign.status]).toEqual([403, 403, 403]);
    expect([adminEditOwn.status, ownerEdit.status]).toEqual([200, 200]);

    // SUPERVISOR di luar scope project ditolak 403 AREA_SCOPE_FORBIDDEN
    vi.spyOn(ProjectRepository, "findAccessMeta")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce(makeProject());
    const supOutScope = await invokeApp<ApiEnvelope>(app, {
      method: "GET",
      path: `/api/v1/fields/supervisor/projects/${PROJ_ID}/comms`,
      headers: { Cookie: `${AUTH_COOKIES.access}=${makeToken(supActor)}` },
    });
    expect(supOutScope.status).toBe(403);
    expect(supOutScope.body.error?.code).toBe("AREA_SCOPE_FORBIDDEN");
  });

  it("[BR-12 / BR-39 & Validation] Menolak mutasi pada project arsip (422) & validasi subjek/rentang tanggal invalid", async () => {
    mockProjectAccessMeta({ id: PROJ_ID, timezone: "Asia/Makassar", archivedAt: now });
    await expect(
      CommsService.createEntry(ownerActor, PROJ_ID, {
        entryDate: "2026-11-20",
        direction: CommsDirection.INBOUND,
        subject: "Catatan Arsip",
      }),
    ).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED", statusCode: 422 });

    const headers = { Cookie: `${AUTH_COOKIES.access}=${makeToken(ownerActor)}` };
    const [badSubject, badRange] = await Promise.all([
      invokeApp<ApiEnvelope>(app, {
        method: "POST",
        path: `/api/v1/office/projects/${PROJ_ID}/comms`,
        headers,
        body: { entryDate: "2026-11-20", direction: "INBOUND", subject: "   " },
      }),
      invokeApp<ApiEnvelope>(app, {
        method: "GET",
        path: `/api/v1/office/projects/${PROJ_ID}/comms?dateFrom=2026-11-20&dateTo=2026-11-10`,
        headers,
      }),
    ]);
    expect(badSubject.status).toBe(422);
    expect(badRange.status).toBe(422);
  });
});
