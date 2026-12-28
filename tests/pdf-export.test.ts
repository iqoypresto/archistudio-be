vi.mock("../src/core/pdf/pdf-artifact.service.js", () => ({
  cachedPdf: async (_source: unknown, filename: string, build: (signal: AbortSignal) => Promise<Buffer>) =>
    ({ filename, buffer: await build(AbortSignal.timeout(15_000)) }),
}));
import { Prisma, ProjectStatus, ReportStatus, ReportType, WeatherType } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import { PdfExportService } from "../src/workspaces/office/pdf-export/pdf-export.service.js";
import { ReportArchiveService } from "../src/shared/reporting/report-archive.service.js";
import { buildTemplateADefinition } from "../src/workspaces/office/pdf-export/pdf-export.template-a.js";

type ProjectWithReportPhotos = Prisma.ProjectGetPayload<{
  include: {
    areas: {
      include: {
        assignments: true;
        reports: {
          include: { photos: true };
        };
      };
    };
  };
}>;

describe("TASK-08 Backend Export PDF Laporan Harian Opsi A (US-15, BR-27..BR-31)", () => {
  it("[BR-31] membangun definisi dokumen pdfmake Template seragam tanpa LOKASI PEKERJAAN dan dalam WIB", () => {
    const docDef = buildTemplateADefinition({
      projectCode: "VLA01",
      projectName: "Villa Canggu",
      location: "Badung, Bali",
      clientName: "Ibu Clara",
      reportDate: "2026-11-05",
      scopeLabel: "2 Area",
      areas: [
        {
          areaCode: "A",
          areaName: "Struktur Utama",
          hasReport: true,
          reportNumber: "LH/VLA01/A/20261105",
          reportType: "WORK",
          weather: WeatherType.CERAH,
          workerCount: 8,
          progressText: "Pengecoran balok lantai 2 selesai 100%.",
          obstaclesText: "Tidak ada",
          tomorrowPlanText: "Pemasangan bekisting kolom lantai 3.",
          isLate: false,
          submittedAt: "2026-11-05T09:30:00.000Z",
          signedByName: "Ahmad Fauzi",
          signedByTitle: "Supervisor Lapangan",
          photos: [],
        },
        {
          areaCode: "B",
          areaName: "Finishing",
          hasReport: false,
          photos: [],
        },
      ],
    });

    expect(docDef.pageSize).toBe("A4");
    expect(docDef.pageOrientation).toBe("portrait");
    expect(Array.isArray(docDef.content)).toBe(true);
    const serialized = JSON.stringify(docDef);
    expect(serialized).toContain("A R C H I S T U D I O");
    expect(serialized).toContain("CAKUPAN");
    expect(serialized).toContain("16:30 WIB");
    expect(serialized).not.toContain("LOKASI PEKERJAAN");
    expect(serialized).not.toContain("(UTC)");
  });

  it("[US-15 / BR-30] menghasilkan buffer biner PDF dengan nama project dan tanggal manusiawi", async () => {
    vi.spyOn(ReportArchiveService, "process").mockResolvedValue(undefined);
    const createdAt = new Date("2026-11-01T00:00:00.000Z");
    const updatedAt = new Date("2026-11-05T00:00:00.000Z");
    const project: ProjectWithReportPhotos = {
      id: "proj-1",
      code: "VLA01",
      name: "Villa Canggu",
      location: "Bali",
      clientName: "Ibu Clara",
      startDate: new Date("2026-11-01T00:00:00.000Z"),
      operationalStartDate: null,
      endDate: null,
      status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta",
      routineHolidays: [0],
      completedAt: null,
      deletedAt: null,
      createdAt,
      updatedAt,
      areas: [
        {
          id: "area-1",
          projectId: "proj-1",
          code: "A",
          name: "Struktur",
          deletedAt: null,
          createdAt,
          updatedAt,
          assignments: [{
            id: "assignment-1",
            areaId: "area-1",
            supervisorId: "supervisor-1",
            assignedById: "owner-1",
            startDate: new Date("2026-11-01T00:00:00.000Z"),
            endDate: null,
            createdAt,
            updatedAt,
          }],
          reports: [
            {
              id: "rep-1",
              reportNumber: "LH/VLA01/A/20261105",
              areaId: "area-1",
              supervisorId: "supervisor-1",
              reportDate: new Date("2026-11-05T00:00:00.000Z"),
              reportType: ReportType.WORK,
              status: ReportStatus.SUBMITTED,
              weather: WeatherType.CERAH,
              workerCount: 5,
              progressText: "Pengecoran balok selesai.",
              obstaclesText: null,
              tomorrowPlanText: null,
              noWorkReason: null,
              isLate: false,
              archivedAt: null,
              submittedAt: new Date("2026-11-05T16:00:00.000Z"),
              signedByName: "Ahmad Fauzi",
              signedByTitle: "Supervisor",
              createdAt,
              updatedAt,
              photos: [],
            },
          ],
        },
      ],
    };
    vi.spyOn(prisma.project, "findFirst").mockResolvedValue(project);

    const result = await PdfExportService.generateDailyReportPdf("proj-1", "2026-11-05");

    expect(result.filename).toBe("VLA01 - Laporan Harian - 5 Nov 2026.pdf");
    expect(result.buffer).toBeInstanceOf(Buffer);
    expect(result.buffer.length).toBeGreaterThan(100);
  }, 20_000);

  it("[Wave 1B] menolak export PDF harian pada hari libur rutin agar tidak menghasilkan PDF kosong", async () => {
    vi.spyOn(ReportArchiveService, "process").mockResolvedValue(undefined);
    const createdAt = new Date("2026-11-01T00:00:00.000Z");
    vi.spyOn(prisma.project, "findFirst").mockResolvedValue({
      id: "proj-1",
      code: "VLA01",
      name: "Villa Canggu",
      location: "Bali",
      clientName: "Ibu Clara",
      startDate: new Date("2026-11-01T00:00:00.000Z"),
      endDate: null,
      status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta",
      routineHolidays: [0],
      completedAt: null,
      deletedAt: null,
      createdAt,
      updatedAt: createdAt,
      areas: [],
    } as unknown as ProjectWithReportPhotos);

    await expect(
      PdfExportService.generateDailyReportPdf("proj-1", "2026-11-08"),
    ).rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 422 });
  });
});
