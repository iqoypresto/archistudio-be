import { describe, expect, it } from "vitest";
import { ProjectStatus, ReportStatus, ReportType, Role, WeatherType } from "@prisma/client";
import {
  assertSubmitCompleteness,
  buildReportNumber,
  mapReportDetail,
  mapReportListItem,
  toIsoDateOnly,
} from "../src/shared/reporting/report.helper.js";

const date = new Date("2026-12-22T03:04:05.000Z");
const baseRecord = {
  id: "report-1", reportNumber: "LH/P1/A1/20261222", reportDate: date, reportType: ReportType.WORK,
  status: ReportStatus.SUBMITTED, isLate: false, submittedAt: null, archivedAt: null,
  signedByName: null, signedByTitle: null, _count: { photos: 0 },
  area: { id: "area-1", code: "A1", name: "Area", project: {
    id: "project-1", code: "P1", name: "Project", timezone: "Asia/Jakarta", status: ProjectStatus.BERJALAN,
  } },
  supervisor: { id: "supervisor-1", name: "Budi", jobTitle: "Supervisor", role: Role.SUPERVISOR },
};

describe("report helper", () => {
  it("normalizes report dates and generates uppercase report numbers", () => {
    expect(toIsoDateOnly(date)).toBe("2026-12-22");
    expect(buildReportNumber("p1", "a1", "2026-12-22")).toBe("LH/P1/A1/20261222");
  });

  it("validates NO_WORK reports and rejects missing reasons or invalid photo counts", () => {
    expect(() => assertSubmitCompleteness({ reportType: ReportType.NO_WORK, noWorkReason: "  ", photosCount: 1 }))
      .toThrowError(expect.objectContaining({ code: "NO_WORK_REASON_OR_PHOTO_REQUIRED" }));
    expect(() => assertSubmitCompleteness({ reportType: ReportType.NO_WORK, noWorkReason: "Libur", photosCount: 0 }))
      .toThrowError(expect.objectContaining({ code: "NO_WORK_REASON_OR_PHOTO_REQUIRED" }));
    expect(() => assertSubmitCompleteness({ reportType: ReportType.NO_WORK, noWorkReason: "Libur", photosCount: 16 }))
      .toThrowError(expect.objectContaining({ code: "INVALID_PHOTO_COUNT" }));
    expect(() => assertSubmitCompleteness({ reportType: ReportType.NO_WORK, noWorkReason: "Libur", photosCount: 1 })).not.toThrow();
  });

  it("requires WORK report fields and accepts complete zero-worker reports", () => {
    expect(() => assertSubmitCompleteness({ reportType: ReportType.WORK, photosCount: 0 }))
      .toThrowError(expect.objectContaining({ code: "INVALID_PHOTO_COUNT" }));
    expect(() => assertSubmitCompleteness({ reportType: ReportType.WORK, photosCount: 16 }))
      .toThrowError(expect.objectContaining({ code: "INVALID_PHOTO_COUNT" }));
    expect(() => assertSubmitCompleteness({
      reportType: ReportType.WORK, photosCount: 1, progressText: "Selesai", obstaclesText: "", tomorrowPlanText: "Besok", weather: WeatherType.CERAH, workerCount: 0,
    })).toThrowError(expect.objectContaining({ code: "VALIDATION_ERROR" }));
    expect(() => assertSubmitCompleteness({
      reportType: ReportType.WORK, photosCount: 1, progressText: " Selesai ", obstaclesText: " Lancar ", tomorrowPlanText: " Lanjut ", weather: WeatherType.CERAH, workerCount: 0,
    })).not.toThrow();
    expect(() => assertSubmitCompleteness({
      reportType: ReportType.WORK, photosCount: 1, progressText: "Selesai", obstaclesText: "Lancar", tomorrowPlanText: "Lanjut", weather: WeatherType.CERAH, workerCount: -1,
    })).toThrowError(expect.objectContaining({ code: "VALIDATION_ERROR" }));
  });

  it("maps list and detail records with nullable timestamps and photo metadata", () => {
    const listItem = mapReportListItem(baseRecord as never);
    expect(listItem).toMatchObject({ reportDate: "2026-12-22", lateLabel: null, submittedAt: null, archivedAt: null, photoCount: 0 });

    const lateItem = mapReportListItem({
      ...baseRecord, isLate: true, submittedAt: date, archivedAt: date, _count: { photos: 2 },
    } as never);
    expect(lateItem).toMatchObject({ lateLabel: "Diunggah terlambat", submittedAt: date.toISOString(), archivedAt: date.toISOString(), photoCount: 2 });

    const detail = mapReportDetail({
      ...baseRecord,
      progressText: "Progres", obstaclesText: null, tomorrowPlanText: "Lanjut", weather: WeatherType.BERAWAN,
      workerCount: 2, noWorkReason: null,
      area: { ...baseRecord.area, project: { ...baseRecord.area.project, location: "Ubud", clientName: "Client" } },
      photos: [
        { id: "photo-1", storedFileId: "file-1", caption: "Pagi", sortOrder: 0, takenAt: date,
          storedFile: { fileName: "photo.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedAt: date } },
        { id: "photo-2", storedFileId: "file-2", caption: null, sortOrder: 1, takenAt: null,
          storedFile: { fileName: "photo-2.jpg", mimeType: "image/jpeg", sizeBytes: 120, uploadedAt: null } },
      ],
    } as never);
    expect(detail).toMatchObject({
      photoCount: 2, project: { location: "Ubud", clientName: "Client" }, progressText: "Progres", workerCount: 2,
      photos: [
        { id: "photo-1", contentPath: "/files/file-1/content", takenAt: date.toISOString(), uploadedAt: date.toISOString() },
        { id: "photo-2", contentPath: "/files/file-2/content", takenAt: null, uploadedAt: null },
      ],
    });
  });
});
