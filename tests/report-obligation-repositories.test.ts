import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import type { SupervisorReportWorkItem } from "../src/shared/reporting/report-obligation.type.js";
import { ReportAreaStatusRepository } from "../src/workspaces/fields/supervisor/reports/report-area-status.repository.js";
import { ReportWorkItemRepository } from "../src/workspaces/fields/supervisor/reports/report-work-item.repository.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $queryRaw: vi.fn() } }));

const queryRaw = vi.mocked(prisma.$queryRaw);
const sqlCall = () => queryRaw.mock.calls[0]?.[0] as unknown as {
  sql: string;
  values: unknown[];
};

beforeEach(() => queryRaw.mockReset());
afterEach(() => vi.restoreAllMocks());

describe("ReportAreaStatusRepository", () => {
  it("queries only active assignments and sends the supervisor plus WIB business date", async () => {
    queryRaw.mockResolvedValueOnce([] as never);
    const now = new Date("2026-12-22T10:30:00.000Z");

    await expect(ReportAreaStatusRepository.list("spv-1", now)).resolves.toEqual([]);

    const query = sqlCall();
    expect(query.sql).toContain('aa.supervisor_id =');
    expect(query.sql).toContain("aa.start_date <=");
    expect(query.sql).toContain("aa.end_date IS NULL");
    expect(query.sql).toContain("a.deleted_at IS NULL");
    expect(query.sql).toContain("p.status = 'BERJALAN'");
    expect(query.sql).toContain("coalesce(p.operational_start_date, p.start_date)");
    expect(query.values).toContain("spv-1");
    expect(query.values).toContain("2026-12-22");
  });

  it("surfaces raw query failures", async () => {
    const failure = new Error("database unavailable");
    queryRaw.mockRejectedValueOnce(failure);

    await expect(ReportAreaStatusRepository.list("spv-1", new Date("2026-12-22T00:00:00Z")))
      .rejects.toBe(failure);
  });
});

describe("ReportWorkItemRepository", () => {
  it("escapes search wildcards, applies status and paging, and returns page metadata", async () => {
    const item = {
      id: "obligation:area-1:2026-12-22",
      reportId: null,
      projectId: "project-1",
      projectName: "Project A",
      areaId: "area-1",
      areaCode: "A-1",
      areaName: "Site A",
      reportDate: "2026-12-22",
      status: "MISSING",
      action: "CREATE_REPORT",
      canCreate: true,
      blockedReason: null,
      requiredReportDate: null,
      wouldBeLate: true,
    } satisfies SupervisorReportWorkItem;
    queryRaw.mockResolvedValueOnce([{ total: 21, items: [item] }] as never);
    const result = await ReportWorkItemRepository.list("spv-1", {
      status: "MISSING", page: 3, pageSize: 10, search: "Site_%\\",
    }, new Date("2026-12-22T10:30:00.000Z"));

    expect(result).toEqual({
      items: [item],
      meta: { page: 3, pageSize: 10, totalItems: 21, totalPages: 3, hasNextPage: false, hasPreviousPage: true },
    });
    const query = sqlCall();
    expect(query.sql).toContain("generate_series");
    expect(query.sql).toContain("PREVIOUS_REPORT_REQUIRED");
    expect(query.sql).toContain("LIMIT");
    expect(query.sql).toContain("OFFSET");
    expect(query.values).toContain("spv-1");
    expect(query.values).toContain("MISSING");
    expect(query.values).toContain("%Site\\_\\%\\\\%");
    expect(query.values).toContain(10);
    expect(query.values).toContain(20);
  });

  it("returns empty default metadata when the query produces no row", async () => {
    queryRaw.mockResolvedValueOnce([] as never);

    await expect(ReportWorkItemRepository.list(
      "spv-1", { status: "ALL", page: 2, pageSize: 5 }, new Date("2026-12-22T10:30:00.000Z"),
    ))
      .resolves.toEqual({
        items: [],
        meta: { page: 2, pageSize: 5, totalItems: 0, totalPages: 1, hasNextPage: false, hasPreviousPage: true },
      });
  });

  it("surfaces raw query failures", async () => {
    const failure = new Error("database unavailable");
    queryRaw.mockRejectedValueOnce(failure);

    await expect(ReportWorkItemRepository.list(
      "spv-1", { status: "ALL", page: 1, pageSize: 10 }, new Date("2026-12-22T10:30:00.000Z"),
    ))
      .rejects.toBe(failure);
  });
});
