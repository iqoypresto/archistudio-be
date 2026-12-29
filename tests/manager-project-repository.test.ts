import { beforeEach, describe, expect, it, vi } from "vitest";

const db = vi.hoisted(() => ({
  drawingCount: vi.fn(),
  commsCount: vi.fn(),
  projectFindUnique: vi.fn(),
}));

vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    drawing: { count: db.drawingCount },
    commsEntry: { count: db.commsCount },
    project: { findUnique: db.projectFindUnique },
  },
}));

import { ManagerProjectRepository } from "../src/workspaces/fields/site-manager/projects/manager-project.repository.js";

describe("ManagerProjectRepository.counts", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    db.drawingCount.mockResolvedValue(1);
    db.commsCount.mockResolvedValue(2);
  });

  it("falls back to startDate when a BERJALAN project has null operationalStartDate", async () => {
    db.projectFindUnique.mockResolvedValue({
      status: "BERJALAN",
      clientName: "Klien A",
      location: "Sidoarjo",
      startDate: new Date("2026-12-20T00:00:00.000Z"),
      operationalStartDate: null,
      routineHolidays: [0],
    });

    const result = await ManagerProjectRepository.counts("p-1");
    expect(result).toEqual({
      drawingCount: 1,
      commsCount: 2,
      clientName: "Klien A",
      location: "Sidoarjo",
      operationalStartDate: "2026-12-20",
      routineHolidays: [0],
      routineHolidayLabels: ["Minggu"],
    });
  });

  it("prefers operationalStartDate when explicitly set on a BERJALAN project", async () => {
    db.projectFindUnique.mockResolvedValue({
      status: "BERJALAN",
      clientName: "Klien A",
      location: "Sidoarjo",
      startDate: new Date("2026-12-01T00:00:00.000Z"),
      operationalStartDate: new Date("2026-12-26T00:00:00.000Z"),
      routineHolidays: [6, 0, 0],
    });

    const result = await ManagerProjectRepository.counts("p-1");
    expect(result.operationalStartDate).toBe("2026-12-26");
    expect(result.routineHolidayLabels).toEqual(["Minggu", "Sabtu"]);
  });

  it("returns null operationalStartDate when project is still PERSIAPAN", async () => {
    db.projectFindUnique.mockResolvedValue({
      status: "PERSIAPAN",
      clientName: "Klien B",
      location: "Surabaya",
      startDate: new Date("2027-01-05T00:00:00.000Z"),
      operationalStartDate: null,
      routineHolidays: [],
    });

    const result = await ManagerProjectRepository.counts("p-2");
    expect(result.operationalStartDate).toBeNull();
    expect(result.routineHolidayLabels).toEqual([]);
  });
});
