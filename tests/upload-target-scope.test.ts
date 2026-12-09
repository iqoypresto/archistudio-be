import { afterEach, describe, it, expect, vi } from "vitest";
import { StoredFileStatus } from "@prisma/client";
import { app } from "../src/app.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { FileRepository } from "../src/shared/files/file.repository.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { AREA_ID, PROJECT_ID, STORED_FILE_ID, SESSION_ID, mockArea, supHeader, siteManagerHeader } from "./helpers/upload-target.fixture.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
interface ApiEnvelope { success: boolean; error?: { code: string } }
describe("Upload target access scope", () => {
  afterEach(() => vi.restoreAllMocks());
  it("menolak supervisor mengakses area lain (AC-07.1, BR-03)", async () => {
    mockArea("sup-lain");
    const uploadRes = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: supHeader("sup-1"),
      body: {
        areaId: AREA_ID,
        reportSessionId: SESSION_ID,
        reportDate: "2026-11-16",
        file: { fileName: "foto.jpg", contentType: "image/jpeg", fileSizeBytes: 250_000 },
      },
    });
    expect(uploadRes.status).toBe(403);
    expect(uploadRes.body.error?.code).toBe("AREA_SCOPE_FORBIDDEN");

    mockArea("sm-lain");
    const managerUpload = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: siteManagerHeader(),
      body: {
        areaId: AREA_ID,
        reportSessionId: SESSION_ID,
        reportDate: "2026-11-16",
        file: { fileName: "foto.jpg", contentType: "image/jpeg", fileSizeBytes: 250_000 },
      },
    });
    expect(managerUpload.status).toBe(403);
    expect(managerUpload.body.error?.code).toBe("AREA_SCOPE_FORBIDDEN");

    vi.spyOn(FileRepository, "findById").mockResolvedValue({
      id: STORED_FILE_ID,
      driveFileId: "drive-1",
      fileName: "foto.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 250_000,
      status: StoredFileStatus.READY,
      reportPhoto: {
        report: {
          supervisorId: "sup-lain",
          reportDate: new Date("2026-11-16T00:00:00.000Z"),
          area: {
            project: { id: PROJECT_ID },
            assignments: [{ supervisorId: "sup-lain", startDate: new Date("2026-11-01T00:00:00.000Z"), endDate: null }],
            siteManagerAssignments: [],
          },
        },
      },
      paymentRecord: null,
      drawing: null,
      projectDocument: null,
      commsEntry: null,
    } as never);
    vi.spyOn(ProjectRepository, "findById").mockImplementation(async (_id, supervisorUserId, siteManagerUserId) => {
      if (!supervisorUserId && !siteManagerUserId) return { id: PROJECT_ID } as never;
      if (supervisorUserId === "sup-1" || siteManagerUserId === "sm-1") return null;
      return null;
    });
    const viewRes = await invokeApp<ApiEnvelope>(app, {
      method: "GET",
      path: `/api/v1/files/${STORED_FILE_ID}/content`,
      headers: supHeader("sup-1"),
    });
    expect(viewRes.status).toBe(403);
    expect(viewRes.body.error?.code).toBe("AREA_SCOPE_FORBIDDEN");

    const managerViewRes = await invokeApp<ApiEnvelope>(app, {
      method: "GET",
      path: `/api/v1/files/${STORED_FILE_ID}/content`,
      headers: siteManagerHeader(),
    });
    expect(managerViewRes.status).toBe(403);
    expect(managerViewRes.body.error?.code).toBe("AREA_SCOPE_FORBIDDEN");
  });

});
