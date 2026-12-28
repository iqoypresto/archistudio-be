import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SiteManagerReportType } from "@prisma/client";
import type { ManagerReportContext } from "../src/shared/site-manager-reports/site-manager-write.repository.js";

const mocks = vi.hoisted(() => ({ transaction: vi.fn(), existingWeekly: vi.fn() }));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: { $transaction: mocks.transaction, siteManagerReport: { findFirst: mocks.existingWeekly } },
}));

import { assertManagerWrite, SiteManagerWriteRepository } from "../src/shared/site-manager-reports/site-manager-write.repository.js";

const areaRow = {
  id: "area-1", code: "A1", name: "Area",
  project: {
    id: "project-1", code: "P1", name: "Project", status: "BERJALAN",
    startDate: new Date("2026-12-01T00:00:00.000Z"), operationalStartDate: null as Date | null,
    endDate: null as Date | null, completedAt: null as Date | null,
  },
};
const area = { id: "area-1", code: "A1", name: "Area", project: { id: "project-1", code: "P1", name: "Project" } };
const weekly: ManagerReportContext = {
  authorId: "manager-1", areaId: area.id, type: SiteManagerReportType.WEEKLY,
  weekStart: new Date("2026-12-21T00:00:00.000Z"), eventDate: null,
};

function tx(options: { actor?: { id: string } | null; assignment?: typeof areaRow | null } = {}) {
  return {
    $queryRaw: vi.fn().mockResolvedValue([]),
    user: { findFirst: vi.fn().mockResolvedValue(options.actor === undefined ? { id: "manager-1" } : options.actor) },
    siteManagerAssignment: {
      findFirst: vi.fn().mockResolvedValue(
        options.assignment === undefined ? { area: areaRow } : options.assignment ? { area: options.assignment } : null,
      ),
    },
  };
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(new Date("2026-12-23T03:00:00.000Z"));
  for (const mock of Object.values(mocks)) mock.mockReset();
});
afterEach(() => vi.useRealTimers());

describe("SiteManagerWriteRepository", () => {
  it("rejects missing targets, invalid weeks, and future urgent event dates", async () => {
    const transaction = tx();
    await expect(assertManagerWrite(transaction as never, { ...weekly, weekStart: null }))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(assertManagerWrite(transaction as never, { ...weekly, weekStart: new Date("2026-12-22T00:00:00.000Z") }))
      .rejects.toMatchObject({ code: "INVALID_WEEK_START" });
    await expect(assertManagerWrite(transaction as never, {
      ...weekly, type: SiteManagerReportType.URGENT, weekStart: null, eventDate: new Date("2026-12-24T00:00:00.000Z"),
    })).rejects.toMatchObject({ code: "REPORT_DATE_IN_FUTURE" });
    await expect(assertManagerWrite(transaction as never, {
      ...weekly, type: SiteManagerReportType.URGENT, weekStart: null, eventDate: null,
    })).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });

  it("locks project and area writes only after confirming the user is still active", async () => {
    const inactive = tx({ actor: null });
    await expect(assertManagerWrite(inactive as never, weekly, true)).rejects.toMatchObject({ code: "ACCOUNT_INACTIVE" });
    expect(inactive.$queryRaw).toHaveBeenCalledOnce();

    const active = tx();
    await expect(assertManagerWrite(active as never, weekly, true)).resolves.toEqual(area);
    expect(active.$queryRaw).toHaveBeenCalledTimes(3);
    expect(active.user.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: weekly.authorId, role: "SITE_MANAGER", isActive: true, deletedAt: null },
    }));
    expect(active.siteManagerAssignment.findFirst).toHaveBeenCalledWith(expect.objectContaining({
      where: expect.objectContaining({ areaId: weekly.areaId, siteManagerId: weekly.authorId }),
    }));
  });

  it("applies urgent active-assignment constraints and rejects users without scope", async () => {
    const event: ManagerReportContext = {
      authorId: weekly.authorId, areaId: weekly.areaId, type: SiteManagerReportType.URGENT,
      weekStart: null, eventDate: new Date("2026-12-22T00:00:00.000Z"),
    };
    const scoped = tx();
    await expect(assertManagerWrite(scoped as never, event)).resolves.toEqual(area);
    const call = scoped.siteManagerAssignment.findFirst.mock.calls[0]?.[0] as { where: { AND: unknown[] } };
    expect(call.where.AND[0]).toMatchObject({ startDate: { lte: new Date("2026-12-23T00:00:00.000Z") } });
    expect(call.where.AND[0]).toMatchObject({ OR: [{ endDate: null }, { endDate: { gte: new Date("2026-12-23T00:00:00.000Z") } }] });

    const outside = tx({ assignment: null });
    await expect(assertManagerWrite(outside as never, event)).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
  });

  it("rejects PERSIAPAN projects for both weekly and urgent reports", async () => {
    const preparing = { ...areaRow, project: { ...areaRow.project, status: "PERSIAPAN" } };
    const transaction = tx({ assignment: preparing });
    await expect(assertManagerWrite(transaction as never, weekly)).rejects.toMatchObject({ code: "PROJECT_NOT_RUNNING" });
    await expect(assertManagerWrite(transaction as never, {
      ...weekly, type: SiteManagerReportType.URGENT, weekStart: null, eventDate: new Date("2026-12-22T00:00:00.000Z"),
    })).rejects.toMatchObject({ code: "PROJECT_NOT_RUNNING" });
  });

  it("uses operationalStartDate when checking project start bounds", async () => {
    const shifted = { ...areaRow, project: { ...areaRow.project, operationalStartDate: new Date("2026-12-25T00:00:00.000Z") } };
    const transaction = tx({ assignment: shifted });
    await expect(assertManagerWrite(transaction as never, {
      ...weekly, type: SiteManagerReportType.URGENT, weekStart: null, eventDate: new Date("2026-12-23T00:00:00.000Z"),
    })).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
  });

  it("forwards transaction and existing-week lookup calls to Prisma", async () => {
    const transaction = tx();
    mocks.transaction.mockImplementation(async (callback: (client: unknown) => unknown) => callback(transaction));
    await expect(SiteManagerWriteRepository.context(weekly)).resolves.toEqual(area);

    const existing = { id: "report-1" };
    mocks.existingWeekly.mockResolvedValue(existing);
    await expect(SiteManagerWriteRepository.existingWeekly(area.id, weekly.weekStart!)).resolves.toBe(existing);
    expect(mocks.existingWeekly).toHaveBeenCalledWith({
      where: { areaId: area.id, type: "WEEKLY", routineWeekStart: weekly.weekStart }, select: { id: true },
    });
  });
});
