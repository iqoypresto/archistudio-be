import { ReportStatus, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ReportArchiveRepository } from "../src/features/report/report-archive.repository.js";
import { ReportRepository } from "../src/features/report/report.repository.js";
import { ReportReadService } from "../src/features/report/report-read.service.js";
import { ProjectRepository } from "../src/features/project/project.repository.js";
import { makeReportRecord, TEST_REPORT_ID, TEST_STORED_FILE_ID } from "./helpers/report-fixture.helper.js";

vi.mock("../src/configs/prisma-client.config.js", () => ({ prisma: {} }));
const supervisor = { id: "sup-1", role: Role.SUPERVISOR, username: "sup1", name: "Budi", jobTitle: "Supervisor" };

describe("BR-25 — detail dan arsip laporan terkirim", () => {
  afterEach(() => vi.restoreAllMocks());

  it("detail arsip mempertahankan foto, paraf, dan timestamp", async () => {
    const now = new Date("2026-11-17T01:00:00Z");
    const record = makeReportRecord({ status: ReportStatus.SUBMITTED });
    vi.spyOn(ProjectRepository, "findById").mockResolvedValue({ id: record.area.project.id } as never);
    const find = vi.spyOn(ReportRepository, "findReportDetailById")
      .mockResolvedValueOnce(record).mockResolvedValueOnce({ ...record, archivedAt: now });
    vi.spyOn(ReportArchiveRepository, "findTimezones").mockResolvedValue(["Asia/Jakarta"]);
    const update = vi.spyOn(ReportArchiveRepository, "archiveBefore").mockResolvedValue({ count: 1 });
    const result = await ReportReadService.detail(TEST_REPORT_ID, supervisor, now);
    expect(result.archivedAt).toBe(now.toISOString());
    expect(result.signedByName).toBe("Budi Pengawas");
    expect(result.photos[0]?.contentPath).toBe(`/files/${TEST_STORED_FILE_ID}/content`);
    expect(update).toHaveBeenCalledWith({ id: TEST_REPORT_ID }, "Asia/Jakarta", new Date("2026-11-17"), now);
    find.mockResolvedValue({ ...record, archivedAt: now });
    await ReportReadService.detail(TEST_REPORT_ID, supervisor, new Date("2026-11-18"));
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("menolak detail lintas area sebelum mutasi arsip", async () => {
    vi.spyOn(ReportRepository, "findReportDetailById").mockResolvedValue(
      makeReportRecord({ status: ReportStatus.SUBMITTED }),
    );
    vi.spyOn(ProjectRepository, "findById")
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "22222222-2222-4222-8222-222222222222" } as never);
    const update = vi.spyOn(ReportArchiveRepository, "findTimezones");
    await expect(ReportReadService.detail(TEST_REPORT_ID, { ...supervisor, id: "outsider" }))
      .rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    expect(update).not.toHaveBeenCalled();
  });
});
