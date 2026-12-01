import { ReportStatus, Role, StoragePurpose, StorageTargetType, StoredFileStatus, UploadSessionPhotoStatus } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { ReportRepository } from "../src/features/report/report.repository.js";
import { ReportUploadSessionRepository } from "../src/features/report/report-upload-session.repository.js";
import { signAccessToken } from "../src/utils/auth/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import {
  makeReportRecord,
  makeSupervisorAuthHeader,
  TEST_AREA_ID,
  TEST_PROJECT_ID,
  TEST_REPORT_ID,
  TEST_STORED_FILE_ID,
} from "./helpers/report-fixture.helper.js";

vi.mock("../src/configs/prisma-client.config.js", () => ({ prisma: {} }));
vi.mock("../src/features/report/report-archive.service.js", () => ({
  ReportArchiveService: { process: vi.fn().mockResolvedValue(undefined) },
}));

interface ApiEnvelope<T = Record<string, unknown>> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

const SESSION_ID = "55555555-5555-4555-8555-555555555555";

function reportBody() {
  return {
    areaId: TEST_AREA_ID,
    reportDate: "2026-11-16",
    reportType: "WORK",
    progressText: "Pengecoran sloof selesai 80%",
    obstaclesText: "Tidak ada",
    tomorrowPlanText: "Lanjut pemasangan kolom",
    weather: "CERAH",
    workerCount: 12,
    photos: [{ storedFileId: TEST_STORED_FILE_ID, caption: "Sloof", sortOrder: 0 }],
    sessionId: SESSION_ID,
  };
}

function fieldHeader(role: Role, userId: string) {
  return {
    Authorization: `Bearer ${signAccessToken({
      sid: "a".repeat(64),
      sub: userId,
      role,
      username: role.toLowerCase(),
      name: role === Role.SITE_MANAGER ? "Budi Site Manager" : "Budi Pengawas",
      jobTitle: role === Role.SITE_MANAGER ? "Site Manager" : "Supervisor",
    })}`,
  };
}

function mockValidSubmit(actorId = "sup-1") {
  vi.spyOn(ReportRepository, "findAreaContextForSubmit").mockResolvedValue({
    id: TEST_AREA_ID,
    code: "A",
    project: {
      id: TEST_PROJECT_ID, code: "VLA01",
      startDate: new Date("2026-11-16T00:00:00.000Z"), endDate: null,
      status: "BERJALAN", archivedAt: null,
      timezone: "Asia/Jakarta", routineHolidays: [0],
    },
    assignments: [{ supervisorId: actorId, startDate: new Date("2026-11-16T00:00:00.000Z"), endDate: null }],
    reports: [], unlocks: [],
  } as never);
  const finalizingAt = new Date("2026-11-16T10:00:00.000Z");
  vi.spyOn(ReportUploadSessionRepository, "claimForFinalizing").mockResolvedValue(finalizingAt);
  vi.spyOn(ReportUploadSessionRepository, "findOwned").mockResolvedValue({
    id: SESSION_ID, areaId: TEST_AREA_ID, reportDate: new Date("2026-11-16T00:00:00.000Z"),
    updatedAt: finalizingAt,
    photos: [{
      status: UploadSessionPhotoStatus.PENDING,
      storedFileId: TEST_STORED_FILE_ID,
      storedFile: {
        status: StoredFileStatus.READY,
        uploadedById: actorId,
        purpose: StoragePurpose.REPORT_PHOTO,
        targetType: StorageTargetType.REPORT_UPLOAD_SESSION,
        targetId: SESSION_ID,
      },
    }],
  } as never);
  vi.spyOn(ReportUploadSessionRepository, "finalizeAndCreateReport").mockResolvedValue(
    makeReportRecord({ status: ReportStatus.SUBMITTED }) as never,
  );
}

describe("Field role report direct submission", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    vi.useRealTimers();
  });

  it("Supervisor mengirim laporan langsung dan membubuhkan paraf setelah sesi foto dikonfirmasi", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-16T10:00:00.000Z"));
    mockValidSubmit();
    const res = await invokeApp<ApiEnvelope<{ reportNumber: string; status: ReportStatus; isLate: boolean }>>(app, {
      method: "POST", path: "/api/v1/reports/submit",
      headers: makeSupervisorAuthHeader(), body: reportBody(),
    });
    expect(res.status).toBe(201);
    expect(res.body.data).toMatchObject({
      reportNumber: "LH/VLA01/A/20261116", status: ReportStatus.SUBMITTED, isLate: false,
    });
    expect(ReportUploadSessionRepository.finalizeAndCreateReport).toHaveBeenCalledWith(
      expect.objectContaining({ report: expect.objectContaining({ signedByName: "Budi Pengawas" }) }),
    );
  });

  it("Site Manager mengikuti alur Supervisor dan mengirim langsung tanpa approval terpisah", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date("2026-11-16T10:00:00.000Z"));
    mockValidSubmit("sm-1");
    const res = await invokeApp<ApiEnvelope<{ status: ReportStatus }>>(app, {
      method: "POST", path: "/api/v1/reports/submit",
      headers: fieldHeader(Role.SITE_MANAGER, "sm-1"), body: reportBody(),
    });

    expect(res.status).toBe(201);
    expect(res.body.data?.status).toBe(ReportStatus.SUBMITTED);
    expect(ReportUploadSessionRepository.finalizeAndCreateReport).toHaveBeenCalledWith(
      expect.objectContaining({ report: expect.objectContaining({ signedByName: "Budi Site Manager" }) }),
    );
  });

  it("mengembalikan kewajiban tanggal hanya sebagai laporan yang belum terkirim", async () => {
    vi.spyOn(ReportRepository, "findReportsPaginated").mockResolvedValue([[], 0]);
    const res = await invokeApp<ApiEnvelope<unknown[]>>(app, {
      method: "GET", path: "/api/v1/reports?page=1&pageSize=10",
      headers: makeSupervisorAuthHeader("sup-1"),
    });
    expect(res.status).toBe(200);
    expect(ReportRepository.findReportsPaginated).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ status: ReportStatus.SUBMITTED }),
    }));
  });

  it("retry setelah commit mengembalikan laporan yang sama tanpa membuat transaksi baru", async () => {
    mockValidSubmit();
    const area = await ReportRepository.findAreaContextForSubmit(TEST_AREA_ID);
    const existing = makeReportRecord();
    vi.mocked(ReportRepository.findAreaContextForSubmit).mockResolvedValue({
      ...area!, reports: [{ id: existing.id, reportDate: existing.reportDate,
        status: ReportStatus.SUBMITTED, supervisorId: "sup-1" }],
    });
    vi.spyOn(ReportRepository, "findReportDetailById").mockResolvedValue(existing as never);
    const res = await invokeApp<ApiEnvelope<{ id: string }>>(app, {
      method: "POST", path: "/api/v1/field/reports/submit",
      headers: makeSupervisorAuthHeader(), body: reportBody(),
    });
    expect(res.status).toBe(201);
    expect(res.body.data?.id).toBe(existing.id);
    expect(ReportUploadSessionRepository.claimForFinalizing).not.toHaveBeenCalled();
    expect(ReportUploadSessionRepository.finalizeAndCreateReport).not.toHaveBeenCalled();
  });

  it.each([
    ["/api/v1/reports/draft", "POST"],
    [`/api/v1/reports/${TEST_REPORT_ID}/submit`, "POST"],
  ])("tidak lagi menyediakan endpoint draft lama (%s)", async (path, method) => {
    const res = await invokeApp<ApiEnvelope>(app, {
      method: method as "POST", path, headers: makeSupervisorAuthHeader(), body: {},
    });
    expect(res.status).toBe(404);
  });
});
