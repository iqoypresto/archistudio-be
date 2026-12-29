import { describe, expect, it, vi } from "vitest";
import { assertManagerWrite } from "../src/shared/site-manager-reports/site-manager-write.repository.js";

function fakeTx(options: { matchTarget?: unknown; fallbackScope?: unknown }) {
  const findFirst = vi.fn()
    .mockResolvedValueOnce(options.matchTarget ?? null)
    .mockResolvedValueOnce(options.fallbackScope ?? null);
  return { siteManagerAssignment: { findFirst } } as never;
}

const baseProject = {
  id: "proj-1",
  code: "KDA",
  name: "Kedai Ahmed",
  status: "BERJALAN",
  startDate: new Date("2026-12-20T00:00:00.000Z"),
  operationalStartDate: new Date("2026-12-25T00:00:00.000Z"),
  endDate: null,
  completedAt: null,
};

const baseAssignment = {
  startDate: new Date("2026-12-25T00:00:00.000Z"),
  endDate: null,
  area: { id: "area-1", code: "A1", name: "Lantai 1", project: baseProject },
};

describe("assertManagerWrite date and scope errors", () => {
  it("throws REPORT_DATE_IN_FUTURE when urgent event date is after today", async () => {
    const future = new Date(Date.now() + 3 * 86_400_000);
    await expect(assertManagerWrite(fakeTx({}), {
      authorId: "sm-1", areaId: "area-1", type: "URGENT", weekStart: null, eventDate: future,
    })).rejects.toMatchObject({ code: "REPORT_DATE_IN_FUTURE" });
  });

  it("throws REPORT_DATE_OUTSIDE_PROJECT when urgent event date is before project operational start date", async () => {
    await expect(assertManagerWrite(fakeTx({ matchTarget: null, fallbackScope: baseAssignment }), {
      authorId: "sm-1", areaId: "area-1", type: "URGENT", weekStart: null, eventDate: new Date("2026-12-24T00:00:00.000Z"),
    })).rejects.toMatchObject({ code: "REPORT_DATE_OUTSIDE_PROJECT" });
  });

  it("throws ASSIGNMENT_ENDED when date is inside project period but outside assignment window", async () => {
    const tx = fakeTx({
      matchTarget: null,
      fallbackScope: {
        ...baseAssignment,
        area: { ...baseAssignment.area, project: { ...baseProject, operationalStartDate: new Date("2026-12-20T00:00:00.000Z") } },
      },
    });
    await expect(assertManagerWrite(tx, {
      authorId: "sm-1", areaId: "area-1", type: "URGENT", weekStart: null, eventDate: new Date("2026-12-22T00:00:00.000Z"),
    })).rejects.toMatchObject({ code: "ASSIGNMENT_ENDED" });
  });

  it("throws AREA_SCOPE_FORBIDDEN when site manager has no active assignment on the area", async () => {
    await expect(assertManagerWrite(fakeTx({ matchTarget: null, fallbackScope: null }), {
      authorId: "sm-1", areaId: "area-1", type: "URGENT", weekStart: null, eventDate: new Date("2026-12-26T00:00:00.000Z"),
    })).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
  });
});
