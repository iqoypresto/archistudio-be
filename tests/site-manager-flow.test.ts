vi.mock("../src/shared/uploads/upload-init.service.js", () => ({ initializeDriveSession: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/shared/uploads/upload-reservation.repository.js", () => ({
  UploadReservationRepository: { bindUri: vi.fn().mockResolvedValue(true), findReusable: vi.fn().mockResolvedValue(null) },
}));
import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { ProjectStatus, ReportStatus, Role, StoredFileStatus } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { FileRepository } from "../src/shared/files/file.repository.js";
import { FileService } from "../src/shared/files/file.service.js";
import { AreaRepository } from "../src/shared/projects/area.repository.js";
import { AreaService } from "../src/workspaces/office/projects/area.service.js";
import { assertCanReadReport, buildReportsWhere } from "../src/shared/reporting/report.guard.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import { UserRepository } from "../src/workspaces/office/members/user.repository.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import * as driveSessionCrypto from "../src/core/storage/drive-session.crypto.js";
import * as driveUploadAdapter from "../src/core/storage/drive-upload.adapter.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { mockProjectAccessMeta } from "./helpers/project-access-meta.helper.js";
import { makeReportRecord } from "./helpers/report-fixture.helper.js";
import { mockStorageReady } from "./helpers/storage-ready.fixture.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
interface ApiEnvelope<T = unknown> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}
const PROJ_ID = "11111111-1111-4111-8111-111111111111";
const SM_ID = "22222222-2222-4222-8222-222222222222";
const now = new Date("2026-11-24T00:00:00.000Z");
const ownerActor: AuthenticatedUser = { id: "u-owner", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const adminActor: AuthenticatedUser = { id: "u-admin", role: Role.ADMIN, username: "admin", name: "Admin", jobTitle: "Admin" };
const smActor: AuthenticatedUser = { id: SM_ID, role: Role.SITE_MANAGER, username: "sm1", name: "Budi SM", jobTitle: "Site Manager" };
const supActor: AuthenticatedUser = { id: "u-sup", role: Role.SUPERVISOR, username: "sup1", name: "Agus Sup", jobTitle: "Supervisor" };

const authHeader = (actor: AuthenticatedUser) => ({
  Cookie: `${AUTH_COOKIES.access}=${signAccessToken({
    sid: "a".repeat(64),
    sub: actor.id,
    role: actor.role,
    username: actor.username,
    name: actor.name,
    jobTitle: actor.jobTitle,
  })}`,
});

describe("REV-01..REV-04 Site Manager Flow, Area Assignment & Comms Access", () => {
  afterEach(() => vi.restoreAllMocks());

  it("[Paket A] AreaAssignment menolak SITE_MANAGER sebagai Supervisor & SITE_MANAGER dilarang melakukan plotting", async () => {
    vi.spyOn(AreaRepository, "findById").mockResolvedValue({
      id: "area-1", projectId: PROJ_ID, code: "A", name: "Area A", createdAt: now, updatedAt: now,
      activeAssignment: null,
      project: { status: ProjectStatus.BERJALAN },
    });
    vi.spyOn(UserRepository, "findById").mockResolvedValue({
      id: SM_ID, name: "Budi SM", username: "sm1", phone: "081234", role: Role.SITE_MANAGER,
      jobTitle: "Site Manager", isActive: true, createdAt: now, updatedAt: now,
    });

    await expect(
      AreaService.assignSupervisor(ownerActor, "area-1", {
        supervisorId: SM_ID, effectiveStartDate: "2026-11-24",
      }),
    ).rejects.toMatchObject({ code: "SUPERVISOR_NOT_ACTIVE", statusCode: 400 });

    await expect(
      AreaService.assignSupervisor(smActor, "area-1", {
        supervisorId: "u-sup", effectiveStartDate: "2026-11-24",
      }),
    ).rejects.toMatchObject({ code: "FORBIDDEN", statusCode: 403 });
  });

  it("[Paket A] SITE_MANAGER mengikuti scope area via siteManagerAssignments", () => {
    const unassignedReport = makeReportRecord({ status: ReportStatus.SUBMITTED });
    expect(() => assertCanReadReport(unassignedReport, smActor)).toThrowError();

    const assignedReport = makeReportRecord({ status: ReportStatus.SUBMITTED });
    assignedReport.area.siteManagerAssignments.push({
      siteManagerId: SM_ID,
      startDate: new Date("2026-11-16T00:00:00.000Z"),
      endDate: null,
    });
    expect(() => assertCanReadReport(assignedReport, smActor)).not.toThrow();

    const smWhere = buildReportsWhere(
      { page: 1, pageSize: 10, sortBy: "reportDate", sortOrder: "desc" },
      smActor,
    );
    expect(smWhere).toMatchObject({
      area: { siteManagerAssignments: { some: { siteManagerId: SM_ID } } },
    });
  });

  it("Comms attachment dapat dibuat OWNER/ADMIN; role field hanya membaca", async () => {
    mockStorageReady(); vi.spyOn(UploadRepository, "findProjectFileContext").mockResolvedValue({ id: PROJ_ID, code: "PROJECT" });
    mockProjectAccessMeta({ id: PROJ_ID, timezone: "Asia/Jakarta" });
    vi.spyOn(UploadRepository, "projectAcceptsFiles").mockResolvedValue(true);
    vi.spyOn(driveUploadAdapter, "createDriveUploadSession").mockResolvedValue("https://www.googleapis.com/upload/drive/v3/files?upload_id=session-1");
    vi.spyOn(driveSessionCrypto, "encryptDriveSessionUri").mockReturnValue("enc:session-1");
    vi.spyOn(UploadSessionRepository, "create").mockResolvedValue({
      storedFile: { id: "sf-comms-1", fileName: "comms.pdf" },
      uploadSession: { id: "us-comms-1", expiresAt: new Date(Date.now() + 86400000), sessionUriCiphertext: null },
    } as never);

    const [ownerRes, adminRes, smRes, supRes] = await Promise.all([
      invokeApp<ApiEnvelope<{ storedFileId: string; uploadSessionId: string }>>(app, {
        method: "POST",
        path: "/api/v1/uploads/sessions",
        headers: authHeader(ownerActor),
        body: {
          purpose: "comms-attachment",
          projectId: PROJ_ID,
          file: { fileName: "owner.pdf", contentType: "application/pdf", fileSizeBytes: 100_000 },
        },
      }),
      invokeApp<ApiEnvelope<{ storedFileId: string; uploadSessionId: string }>>(app, {
        method: "POST",
        path: "/api/v1/uploads/sessions",
        headers: authHeader(adminActor),
        body: {
          purpose: "comms-attachment",
          projectId: PROJ_ID,
          file: { fileName: "admin.pdf", contentType: "application/pdf", fileSizeBytes: 100_000 },
        },
      }),
      invokeApp<ApiEnvelope<{ storedFileId: string; uploadSessionId: string }>>(app, {
        method: "POST",
        path: "/api/v1/uploads/sessions",
        headers: authHeader(smActor),
        body: {
          purpose: "comms-attachment",
          projectId: PROJ_ID,
          file: { fileName: "nota.pdf", contentType: "application/pdf", fileSizeBytes: 100_000 },
        },
      }),
      invokeApp<ApiEnvelope<{ storedFileId: string; uploadSessionId: string }>>(app, {
        method: "POST",
        path: "/api/v1/uploads/sessions",
        headers: authHeader(supActor),
        body: {
          purpose: "comms-attachment",
          projectId: PROJ_ID,
          file: { fileName: "memo.pdf", contentType: "application/pdf", fileSizeBytes: 100_000 },
        },
      }),
    ]);

    expect(ownerRes.status).toBe(201);
    expect(adminRes.status).toBe(201);
    expect(smRes.status).toBe(403);
    expect(supRes.status).toBe(403);
  });

  it("membatasi akses foto laporan URGENT SM berdasarkan eventDate penugasan", async () => {
    vi.spyOn(FileRepository, "findById").mockResolvedValue({
      id: "sf-sm-urgent",
      driveFileId: "drive-urgent",
      fileName: "urgent.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 1200,
      status: StoredFileStatus.READY,
      reportPhoto: null,
      paymentRecord: null,
      agentPayment: null,
      drawing: null,
      projectDocument: null,
      commsEntry: null,
      expensePhoto: null,
      expenseProof: null,
      siteManagerReportPhoto: {
        report: {
          authorId: "sm-author",
          type: "URGENT",
          routineWeekStart: null,
          routineWeekEnd: null,
          eventDate: new Date("2026-11-10T00:00:00.000Z"),
          submittedAt: new Date("2026-11-24T08:00:00.000Z"),
          area: {
            deletedAt: null,
            project: { deletedAt: null },
            siteManagerAssignments: [
              { siteManagerId: SM_ID, startDate: new Date("2026-11-20T00:00:00.000Z"), endDate: null },
            ],
          },
        },
      },
    } as never);

    await expect(FileService.authorizedMetadata("sf-sm-urgent", smActor)).rejects.toMatchObject({
      code: "AREA_SCOPE_FORBIDDEN",
      statusCode: 403,
    });
  });
});
