import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { prisma } from "../src/core/config/prisma.client.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { ReportService } from "../src/shared/reporting/report.service.js";
import { ManagerSupervisorReader } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-reader.service.js";
import { SupervisorPreviewRepository } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-preview.repository.js";
import { SupervisorReportReaderController } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report.controller.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $queryRaw: vi.fn() } }));
vi.mock("../src/shared/reporting/report.service.js", () => ({ ReportService: { listReports: vi.fn(), getReportById: vi.fn() } }));

const manager: AuthenticatedUser = {
  id: "sm-1", role: Role.SITE_MANAGER, username: "sm", name: "Manager", jobTitle: "Site Manager",
};
const owner: AuthenticatedUser = { ...manager, id: "owner-1", role: Role.OWNER };
const res = {} as Response;
const request = (user: AuthenticatedUser | undefined, query: Record<string, unknown> = {}, params: Record<string, unknown> = {}) =>
  ({ user, query, params }) as unknown as Request;

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("ManagerSupervisorReader", () => {
  it("requires the Site Manager role before reading reports", async () => {
    await expect(ManagerSupervisorReader.list({} as never, owner)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(ReportService.listReports).not.toHaveBeenCalled();
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("adds previews for scoped rows and an empty preview when no row was returned", async () => {
    const items = [{ id: "r-1", reportDate: "2026-12-22" }, { id: "r-2", reportDate: "2026-12-21" }];
    const tabCounts = { active: 2, archived: 1 };
    vi.mocked(ReportService.listReports).mockResolvedValue({ items, meta: { page: 1 }, tabCounts } as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id: "r-1", preview: "Progres beton" }] as never);

    await expect(ManagerSupervisorReader.list({} as never, manager)).resolves.toEqual({
      items: [{ ...items[0], preview: "Progres beton" }, { ...items[1], preview: "" }],
      meta: { page: 1 }, tabCounts,
    });
    expect(ReportService.listReports).toHaveBeenCalledWith({}, manager);
    const query = vi.mocked(prisma.$queryRaw).mock.calls[0]?.[0] as unknown as { sql: string; values: unknown[] };
    expect(query.sql).toContain("site_manager_assignments");
    expect(query.sql).toContain("sm.start_date<=");
    expect(query.values).toContain("r-1");
    expect(query.values).toContain("r-2");
    expect(query.values).toContain("sm-1");
  });
});

describe("SupervisorPreviewRepository and reader controller", () => {
  it("avoids a database query for no report ids", async () => {
    await expect(SupervisorPreviewRepository.forReports([], manager.id)).resolves.toEqual([]);
    expect(prisma.$queryRaw).not.toHaveBeenCalled();
  });

  it("serves validated report list/detail and rejects unauthenticated or invalid requests", async () => {
    const listResponse = vi.spyOn(ResponseHelper, "paginated").mockReturnValue(res);
    const detailResponse = vi.spyOn(ResponseHelper, "ok").mockReturnValue(res);
    const id = "11111111-1111-4111-8111-111111111111";
    vi.mocked(ReportService.listReports).mockResolvedValue({ items: [{ id }], meta: { page: 1 } } as never);
    vi.mocked(prisma.$queryRaw).mockResolvedValue([{ id, preview: "Catatan" }] as never);
    vi.mocked(ReportService.getReportById).mockResolvedValue({ id } as never);

    await SupervisorReportReaderController.listReports(request(manager), res);
    await SupervisorReportReaderController.getReportById(request(manager, {}, { id }), res);
    expect(listResponse).toHaveBeenCalledWith(res, expect.any(String), [{ id, preview: "Catatan" }], { page: 1 }, undefined);
    expect(ReportService.getReportById).toHaveBeenCalledWith(id, manager);
    expect(detailResponse).toHaveBeenCalledWith(res, expect.any(String), { id });

    await expect(SupervisorReportReaderController.listReports(request(undefined), res))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(SupervisorReportReaderController.listReports(request(manager, { page: "0" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(SupervisorReportReaderController.getReportById(request(manager, {}, { id: "bad" }), res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});
