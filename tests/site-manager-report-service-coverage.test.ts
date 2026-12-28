import { Prisma, Role, SiteManagerReportType } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "../src/core/security/express.js";

vi.mock("../src/shared/site-manager-reports/site-manager-submit.repository.js", () => ({
  SiteManagerSubmitRepository: { create: vi.fn() },
}));
vi.mock("../src/shared/site-manager-reports/site-manager-report.repository.js", () => ({
  SiteManagerReportRepository: { findObligations: vi.fn(), findProjects: vi.fn() },
}));

import { SiteManagerSubmitRepository } from "../src/shared/site-manager-reports/site-manager-submit.repository.js";
import { SiteManagerReportRepository } from "../src/shared/site-manager-reports/site-manager-report.repository.js";
import { SiteManagerReportService } from "../src/workspaces/fields/site-manager/reports/site-manager-report.service.js";

const manager: AuthenticatedUser = { id: "sm-1", role: Role.SITE_MANAGER, name: "Budi", username: "budi", jobTitle: "SM" };
const owner: AuthenticatedUser = { ...manager, id: "owner-1", role: Role.OWNER };
const uid = "11111111-1111-4111-8111-111111111111";
const body = (overrides: Record<string, unknown> = {}) => ({
  sessionId: uid, reportId: uid, areaId: uid, weekStart: "2026-11-30",
  bodyBlocks: [{ type: "paragraph", text: "Pekerjaan selesai" }],
  photos: [{ storedFileId: uid, caption: "Dokumentasi", position: 0 }], ...overrides,
});

function obligation(areaId: string, projectId: string) {
  return {
    startDate: new Date("2026-12-07T00:00:00.000Z"), endDate: null,
    area: { id: areaId, code: areaId, name: "Area", project: {
      id: projectId, code: projectId, name: "Project", startDate: new Date("2026-12-07T00:00:00.000Z"), endDate: null,
    }, siteManagerReports: [] },
  };
}

function submitted(type: SiteManagerReportType, submittedAt = new Date("2026-12-05T11:01:00.000Z")) {
  return { id: "report-1", type, routineWeekStart: type === "WEEKLY" ? new Date("2026-11-30T00:00:00.000Z") : null,
    routineWeekEnd: type === "WEEKLY" ? new Date("2026-12-06T00:00:00.000Z") : null,
    eventDate: type === "URGENT" ? new Date("2026-12-02T00:00:00.000Z") : null, submittedAt };
}

beforeEach(() => {
  vi.useRealTimers();
  vi.resetAllMocks();
});

describe("SiteManagerReportService coverage", () => {
  it("blocks other roles before reading weekly obligations", async () => {
    await expect(SiteManagerReportService.obligations(owner)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(SiteManagerReportRepository.findObligations).not.toHaveBeenCalled();
  });

  it("filters and paginates current obligations while combining project sources", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T03:00:00.000Z"));
    vi.mocked(SiteManagerReportRepository.findObligations).mockResolvedValue([
      obligation("area-1", "project-1"), obligation("area-2", "project-2"),
    ] as never);
    vi.mocked(SiteManagerReportRepository.findProjects).mockResolvedValue([
      { id: "project-3", code: "P3", name: "Extra" },
    ] as never);

    const result = await SiteManagerReportService.obligations(manager, { page: 1, pageSize: 1 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]).toMatchObject({ weekStart: "2026-12-07", submissionState: "MISSING", canCreate: true });
    expect(result.summary).toEqual({ currentWeekMissing: 2, overdueMissing: 0, totalMissing: 2 });
    expect(result.projects.map(project => project.id)).toEqual(["project-1", "project-2", "project-3"]);
    expect(result.meta).toMatchObject({ totalItems: 2, totalPages: 2, hasNextPage: true, hasPreviousPage: false });

    const filtered = await SiteManagerReportService.obligations(manager, { page: 1, pageSize: 1, projectId: "project-2" });
    expect(filtered.items[0]?.area.project.id).toBe("project-2");
    expect(filtered.meta).toMatchObject({ totalItems: 1, hasNextPage: false, hasPreviousPage: false });
    const nextPage = await SiteManagerReportService.obligations(manager, { page: 2, pageSize: 1 });
    expect(nextPage.items[0]?.area.project.id).toBe("project-2");
    expect(nextPage.meta.hasPreviousPage).toBe(true);
  });

  it("excludes already submitted current-week reports from obligations response", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-08T03:00:00.000Z"));
    const submittedArea = obligation("area-1", "project-1");
    submittedArea.area.siteManagerReports = [
      { id: "rep-1", routineWeekStart: new Date("2026-12-07T00:00:00.000Z"), routineWeekEnd: new Date("2026-12-13T00:00:00.000Z"), submittedAt: new Date("2026-12-08T01:00:00.000Z") },
    ] as never;
    vi.mocked(SiteManagerReportRepository.findObligations).mockResolvedValue([
      submittedArea, obligation("area-2", "project-2"),
    ] as never);
    vi.mocked(SiteManagerReportRepository.findProjects).mockResolvedValue([] as never);

    const result = await SiteManagerReportService.obligations(manager, { page: 1, pageSize: 20 });
    expect(result.items).toHaveLength(1);
    expect(result.items[0]?.area.id).toBe("area-2");
    expect(result.items[0]?.reportId).toBeNull();
    expect(result.summary).toEqual({ currentWeekMissing: 1, overdueMissing: 0, totalMissing: 1 });
    expect(result.meta.totalItems).toBe(1);
    expect(result.projects.map(project => project.id)).toEqual(["project-1", "project-2"]);
  });

  it("creates an on-time weekly report with normalized dates and display fields", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T03:00:00.000Z"));
    vi.mocked(SiteManagerSubmitRepository.create).mockResolvedValue(submitted(SiteManagerReportType.WEEKLY, new Date("2026-12-03T10:59:00.000Z")) as never);
    const result = await SiteManagerReportService.createWeekly(manager, body() as never);
    expect(SiteManagerSubmitRepository.create).toHaveBeenCalledWith(expect.objectContaining({
      id: uid, sessionId: uid, authorId: manager.id, type: SiteManagerReportType.WEEKLY,
      weekStart: new Date("2026-11-30T00:00:00.000Z"), eventDate: null,
    }));
    expect(result).toMatchObject({ late: false, statusTone: "on-time", typeLabel: "Laporan Rutin" });
  });

  it("rejects invalid, future, blank weekly input and non-manager writes before persistence", async () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-12-10T03:00:00.000Z"));
    await expect(SiteManagerReportService.createWeekly(owner, body() as never)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(SiteManagerReportService.createWeekly(manager, body({ weekStart: "2026-12-01" }) as never)).rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    await expect(SiteManagerReportService.createWeekly(manager, body({ weekStart: "2026-12-14" }) as never)).rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    await expect(SiteManagerReportService.createWeekly(manager, body({ bodyBlocks: [{ type: "paragraph", text: "  " }] }) as never)).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(SiteManagerSubmitRepository.create).not.toHaveBeenCalled();
  });

  it("maps duplicate weekly and urgent submissions to their public conflict codes", async () => {
    const duplicate = () => new Prisma.PrismaClientKnownRequestError("duplicate", { code: "P2002", clientVersion: "test" });
    vi.mocked(SiteManagerSubmitRepository.create).mockRejectedValueOnce(duplicate());
    await expect(SiteManagerReportService.createWeekly(manager, body() as never))
      .rejects.toMatchObject({ code: "SITE_MANAGER_WEEKLY_REPORT_EXISTS" });
    vi.mocked(SiteManagerSubmitRepository.create).mockRejectedValueOnce(duplicate());
    await expect(SiteManagerReportService.createUrgent(manager, body({ weekStart: undefined, eventDate: "2026-12-02" }) as never))
      .rejects.toMatchObject({ code: "SM_SUBMISSION_CONFLICT" });
  });

  it("creates urgent reports and lets unrelated repository errors pass through", async () => {
    const urgent = submitted(SiteManagerReportType.URGENT, new Date("2026-12-02T09:00:00.000Z"));
    vi.mocked(SiteManagerSubmitRepository.create).mockResolvedValueOnce(urgent as never);
    const result = await SiteManagerReportService.createUrgent(manager, body({ weekStart: undefined, eventDate: "2026-12-02" }) as never);
    expect(result).toMatchObject({ late: false, statusTone: "urgent", typeLabel: "Laporan Mendesak" });
    const failure = new Error("database unavailable");
    vi.mocked(SiteManagerSubmitRepository.create).mockRejectedValueOnce(failure);
    await expect(SiteManagerReportService.createUrgent(manager, body({ weekStart: undefined, eventDate: "2026-12-02" }) as never)).rejects.toBe(failure);
    await expect(SiteManagerReportService.createUrgent(manager, body({ weekStart: undefined, eventDate: "2026-12-02", bodyBlocks: [{ type: "paragraph", text: " " }] }) as never))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
