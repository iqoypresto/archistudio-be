import { AREA_ID, STORED_FILE_ID, SESSION_ID, mockArea, supHeader, siteManagerHeader } from "./helpers/upload-target.fixture.js";
import { computeAreaReportSchedule } from "../src/core/time/business-date.js";
vi.mock("../src/shared/uploads/upload-init.service.js", () => ({ initializeDriveSession: vi.fn().mockResolvedValue(undefined) }));
vi.mock("../src/shared/uploads/upload-reservation.repository.js", () => ({
  UploadReservationRepository: { bindUri: vi.fn().mockResolvedValue(true), findReusable: vi.fn().mockResolvedValue(null) },
}));
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { ReportUploadSessionService } from "../src/shared/reporting/report-upload-session.service.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import * as driveSessionCrypto from "../src/core/storage/drive-session.crypto.js";
import * as driveUploadAdapter from "../src/core/storage/drive-upload.adapter.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { mockStorageReady } from "./helpers/storage-ready.fixture.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

interface ApiEnvelope<T = Record<string, unknown>> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

describe("Upload Google Drive & Kewajiban Laporan", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("menolak inisiasi upload di luar rentang penugasan (BR-10)", async () => {
    mockArea("sup-1", new Date("2026-11-09T00:00:00.000Z"));
    const res = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: supHeader("sup-1"),
      body: {
        areaId: AREA_ID,
        reportSessionId: SESSION_ID,
        reportDate: "2026-11-10",
        file: { fileName: "foto.jpg", contentType: "image/jpeg", fileSizeBytes: 200_000 },
      },
    });
    expect(res.status).toBe(403);
    expect(res.body.error?.code).toBe("ASSIGNMENT_ENDED");
  });

  it("memvalidasi batas 15 foto, tipe file, dan mengembalikan sesi upload Drive (AC-08.2, BR-16)", async () => {
    mockStorageReady();
    mockArea("sup-1");
    vi.spyOn(ReportUploadSessionService, "assertCanSign").mockResolvedValue({ id: SESSION_ID } as never);
    vi.spyOn(UploadRepository, "countReportSessionPhotos").mockResolvedValueOnce(15);

    const overLimitRes = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: supHeader("sup-1"),
      body: {
        areaId: AREA_ID,
        reportSessionId: SESSION_ID,
        reportDate: "2026-11-16",
        file: { fileName: "foto16.jpg", contentType: "image/jpeg", fileSizeBytes: 120_000 },
      },
    });
    expect(overLimitRes.status).toBe(400);
    expect(overLimitRes.body.error?.code).toBe("INVALID_PHOTO_COUNT");

    vi.spyOn(UploadRepository, "countReportSessionPhotos").mockResolvedValue(2);
    const badMimeRes = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: supHeader("sup-1"),
      body: {
        areaId: AREA_ID,
        reportSessionId: SESSION_ID,
        reportDate: "2026-11-16",
        file: { fileName: "dok.pdf", contentType: "application/pdf", fileSizeBytes: 120_000 },
      },
    });
    expect(badMimeRes.status).toBe(400);
    expect(badMimeRes.body.error?.code).toBe("UNSUPPORTED_FILE_TYPE");

    vi.spyOn(driveUploadAdapter, "createDriveUploadSession").mockResolvedValue(
      "https://www.googleapis.com/upload/drive/v3/files?upload_id=drive-session-1",
    );
    vi.spyOn(driveSessionCrypto, "encryptDriveSessionUri").mockReturnValue("enc:drive-session-1");
    vi.spyOn(UploadSessionRepository, "create").mockResolvedValue({
      storedFile: { id: STORED_FILE_ID, fileName: "progres.jpg" },
      uploadSession: { id: "us-photo-1", expiresAt: new Date(Date.now() + 86400000), sessionUriCiphertext: null },
    } as never);

    const okRes = await invokeApp<
      ApiEnvelope<{ storedFileId: string; uploadSessionId: string; chunkSizeBytes: number }>
    >(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: supHeader("sup-1"),
      body: {
        areaId: AREA_ID,
        reportSessionId: SESSION_ID,
        reportDate: "2026-11-16",
        file: { fileName: "progres.jpg", contentType: "image/jpeg", fileSizeBytes: 180_000 },
      },
    });
    expect(okRes.status).toBe(201);
    expect(okRes.body.data?.storedFileId).toBe(STORED_FILE_ID);
    expect(okRes.body.data?.uploadSessionId).toBe("us-photo-1");
    expect(okRes.body.data?.chunkSizeBytes).toBeGreaterThan(0);

    mockArea("sm-1");
    const siteManagerRes = await invokeApp<
      ApiEnvelope<{ storedFileId: string; uploadSessionId: string; chunkSizeBytes: number }>
    >(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: siteManagerHeader(),
      body: {
        areaId: AREA_ID,
        reportSessionId: SESSION_ID,
        reportDate: "2026-11-16",
        file: { fileName: "foto-sm.webp", contentType: "image/webp", fileSizeBytes: 180_000 },
      },
    });
    expect(siteManagerRes.status).toBe(403);
  });

  it("menghitung pendingDates area melewati libur rutin tanpa mengunci tanggal (Paket A, BR-11)", () => {
    const result = computeAreaReportSchedule({ projectStartDate: "2026-11-12", assignmentStartDate: "2026-11-12",
      todayDate: "2026-11-16", routineHolidays: [0], submittedDates: ["2026-11-12"] });
    expect(result.pendingDates).toEqual(["2026-11-13", "2026-11-14", "2026-11-16"]);
    expect(result.todayDate).toBe("2026-11-16");
  });
});
