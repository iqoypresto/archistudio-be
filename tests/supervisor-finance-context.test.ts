import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import { ExpenseContextRepository } from "../src/shared/finance/expense-context.repository.js";
import { ExpenseContextService } from "../src/shared/finance/expense-context.service.js";
import { ExpenseService } from "../src/shared/finance/expense.service.js";
import { ExpenseRepository } from "../src/shared/finance/expense.repository.js";

const active = { id: "assignment", startDate: new Date("2026-12-01"), endDate: null,
  area: { id: "area-a", code: "A", name: "Area A", projectId: "project-a", project: { id: "project-a", code: "P", name: "Project" } } };
const actor = { id: "spv-a", role: Role.SUPERVISOR, username: "spv", name: "SPV", jobTitle: "Supervisor" };

describe("BR-43/50/54 — konteks pengeluaran SPV", () => {
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-09T03:00:00Z"));
    vi.spyOn(ExpenseContextRepository, "active").mockResolvedValue([active]);
    vi.spyOn(ExpenseContextRepository, "preparing").mockResolvedValue(null);
    vi.spyOn(ExpenseContextRepository, "history").mockResolvedValue([
      { area: active.area, project: active.area.project },
      { area: { id: "old-area", code: "B", name: "Lama" }, project: active.area.project },
    ]);
  });
  afterEach(() => { vi.restoreAllMocks(); vi.useRealTimers(); });

  it("menentukan area/project di server tanpa ID dari browser", async () => {
    await expect(ExpenseContextService.resolve(actor.id, "2026-12-09")).resolves.toEqual({ areaId: "area-a", projectId: "project-a" });
    expect(ExpenseContextRepository.active).toHaveBeenCalledWith(actor.id, new Date("2026-12-09"));
  });
  it.each([{ areaId: "other" }, { projectId: "other" }])("menolak manipulasi konteks %j", async expected => {
    await expect(ExpenseContextService.resolve(actor.id, "2026-12-09", expected)).rejects.toMatchObject({ statusCode: 403, code: "AREA_SCOPE_FORBIDDEN" });
  });
  it("menolak pengeluaran sebelum assignment aktif dan tanggal mendatang", async () => {
    await expect(ExpenseContextService.resolve(actor.id, "2026-11-30")).rejects.toMatchObject({ code: "AREA_SCOPE_FORBIDDEN" });
    await expect(ExpenseContextService.resolve(actor.id, "2026-12-10")).rejects.toMatchObject({ code: "REPORT_DATE_IN_FUTURE" });
  });
  it("tanpa assignment tetap mengembalikan riwayat; pembuatan ditolak", async () => {
    vi.mocked(ExpenseContextRepository.active).mockResolvedValue([]);
    expect((await ExpenseContextService.get(actor.id)).history).toHaveLength(2);
    expect((await ExpenseContextService.get(actor.id)).active).toBeNull();
    expect((await ExpenseContextService.get(actor.id)).preparing).toBeNull();
    await expect(ExpenseContextService.resolve(actor.id, "2026-12-09")).rejects.toMatchObject({ statusCode: 403 });
  });
  it("assignment pada proyek PERSIAPAN mengembalikan preparing dan menolak tulis dengan PROJECT_NOT_RUNNING", async () => {
    vi.mocked(ExpenseContextRepository.active).mockResolvedValue([]);
    vi.mocked(ExpenseContextRepository.preparing).mockResolvedValue({
      area: { id: "area-p", code: "AP", name: "Area Prep", project: { id: "proj-p", code: "PP", name: "Kedai Ahmed" } },
    });
    const ctx = await ExpenseContextService.get(actor.id);
    expect(ctx.active).toBeNull();
    expect(ctx.preparing?.project.name).toBe("Kedai Ahmed");
    await expect(ExpenseContextService.resolve(actor.id, "2026-12-09")).rejects.toMatchObject({
      statusCode: 422, code: "PROJECT_NOT_RUNNING",
    });
  });
  it("assignment ganda tidak dipilih diam-diam", async () => {
    vi.mocked(ExpenseContextRepository.active).mockResolvedValue([active, active]);
    await expect(ExpenseContextService.get(actor.id)).rejects.toMatchObject({ statusCode: 409 });
    await expect(ExpenseContextService.resolve(actor.id, "2026-12-09")).rejects.toMatchObject({ statusCode: 409 });
  });
  it("konteks aktif tidak diulang sebagai konteks historis", async () => {
    const context = await ExpenseContextService.get(actor.id);
    expect(context.active?.startsOn).toBe("2026-12-01");
    expect(context.history.map(item => item.area.id)).toEqual(["old-area"]);
  });
  it("list selalu membatasi pemilik sebelum query data dan count", async () => {
    const list = vi.spyOn(ExpenseRepository, "findMany").mockResolvedValue([[], 0]);
    await ExpenseService.list(actor, { projectId: "p", areaId: "a", dateFrom: "2026-12-07", dateTo: "2026-12-13", page: 1, pageSize: 10 });
    expect(list).toHaveBeenCalledWith(expect.objectContaining({ supervisorId: actor.id, projectId: "p", areaId: "a",
      dateFrom: new Date("2026-12-07"), dateTo: new Date("2026-12-13") }), 0, 10);
  });
  it("summary membatasi area, minggu dan pemilik yang sama", async () => {
    const summary = vi.spyOn(ExpenseRepository, "weeklySummary").mockResolvedValue({ projectId: "p", weekStart: "2026-12-07", weekEnd: "2026-12-13", totalAmount: "0", categories: [] });
    await ExpenseService.weeklySummary(actor, "p", "2026-12-07", "a");
    expect(summary).toHaveBeenCalledWith("p", actor.id, undefined, new Date("2026-12-07"), new Date("2026-12-13"), "a");
  });
  it("summary SM meneruskan filter area sehingga cocok dengan history", async () => {
    const summary = vi.spyOn(ExpenseRepository, "weeklySummaryForSiteManager").mockResolvedValue({ projectId: "p", weekStart: "2026-12-07", weekEnd: "2026-12-13", totalAmount: "0", categories: [] });
    await ExpenseService.weeklySummary({ ...actor, role: Role.SITE_MANAGER }, "p", "2026-12-07", "a");
    expect(summary).toHaveBeenCalledWith(actor.id, "p", new Date("2026-12-07"), new Date("2026-12-13"), "a");
  });
  it("detail milik supervisor lain ditolak", async () => {
    vi.spyOn(ExpenseRepository, "findById").mockResolvedValue({ supervisorId: "other", area: { siteManagerAssignments: [] } } as unknown as NonNullable<Awaited<ReturnType<typeof ExpenseRepository.findById>>>);
    await expect(ExpenseService.detail(actor, "expense-other")).rejects.toMatchObject({ statusCode: 403 });
  });
});
