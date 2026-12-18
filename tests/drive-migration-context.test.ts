import { afterEach, describe, expect, it, vi } from "vitest";
import { domainContexts, resolveMigrationContext } from "../src/shared/storage/drive-migration-context.service.js";
import { DriveMigrationRepository as Repository, type MigrationFile } from "../src/shared/storage/drive-migration.repository.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
afterEach(() => vi.restoreAllMocks());
const project = { id: "project", code: "AS-001", name: "Historical", deletedAt: new Date() };
const area = { project, projectId: "project", code: "A01" };
const date = new Date("2026-12-18");

describe("Historical file mapping follows actual Prisma relations", () => {
  const cases = [
    { reportPhoto: { sortOrder: 1, report: { area, reportDate: date } } },
    { reportUploadSessionPhoto: { session: { area, reportDate: date } } },
    { siteManagerReportPhoto: { position: 1, report: { area, type: "WEEKLY", routineWeekStart: date } } },
    { expensePhoto: { expense: { area, expenseDate: date } } },
    { expenseProof: { area, expenseDate: date } },
    { drawing: { project } }, { projectDocument: { project, type: "INVOICE" } }, { commsEntry: { project } },
  ];
  it.each(cases)("maps domain project context without filtering historical projects: %j", data => {
    expect(domainContexts(data as unknown as MigrationFile)[0]).toMatchObject({ projectId: "project", projectCode: "AS-001", projectName: "Historical" });
  });
  it.each(["AGENT", "FREELANCE"] as const)("maps both payment tables through actual payee type %s", type => {
    const payee = { id: "payee", type, name: "Budi" };
    expect(domainContexts({ paymentRecord: { payee } } as MigrationFile)[0]).toMatchObject({ payeeId: "payee", payeeType: type });
    expect(domainContexts({ agentPayment: { contract: { payee } } } as MigrationFile)[0]).toMatchObject({ payeeId: "payee", payeeType: type });
  });
  it("looks up a pending manager session by reportId, not its primary key", async () => {
    const lookup = vi.spyOn(Repository, "managerSession").mockResolvedValue({ area, type: "URGENT", eventDate: date } as never);
    expect(await resolveMigrationContext({ purpose: "SITE_MANAGER_REPORT_PHOTO", targetType: "SITE_MANAGER_REPORT", targetId: "report-id" } as MigrationFile))
      .toMatchObject({ status: "OK", context: { projectId: "project", reportDate: "2026-12-18", reportKind: "SM_URGENT" } });
    expect(lookup).toHaveBeenCalledWith("report-id");
  });
  it("uses pending expense area qualifier", async () => {
    vi.spyOn(Repository, "area").mockResolvedValue(area as never);
    expect(await resolveMigrationContext({ purpose: "EXPENSE_PROOF", targetType: "EXPENSE", targetQualifier: "area" } as MigrationFile))
      .toMatchObject({ status: "OK", context: { projectId: "project" } });
  });
  it("uses pending SPV target sessions even without the helper relation", async () => {
    vi.spyOn(Repository, "reportSession").mockResolvedValue({ area, reportDate: date } as never);
    expect(await resolveMigrationContext({ purpose: "REPORT_PHOTO", targetType: "REPORT_UPLOAD_SESSION", targetId: "session" } as MigrationFile))
      .toMatchObject({ status: "OK", context: { projectId: "project", reportDate: "2026-12-18" } });
  });
  it("reports conflicting domain/target projects instead of guessing", async () => {
    vi.spyOn(Repository, "project").mockResolvedValue({ ...project, id: "other" } as never);
    expect(await resolveMigrationContext({ purpose: "DRAWING", targetType: "PROJECT", targetId: "other", drawing: { project } } as MigrationFile))
      .toEqual({ status: "CONFLICT" });
  });
  it("reports an unmapped target without mutating it", async () => {
    vi.spyOn(Repository, "project").mockResolvedValue(null);
    expect(await resolveMigrationContext({ purpose: "DRAWING", targetType: "PROJECT", targetId: "missing" } as MigrationFile)).toEqual({ status: "UNMAPPED" });
  });
  it("converts persisted zero-based SPV and SM positions to user-facing photo 01", () => {
    expect(domainContexts({ reportPhoto: { sortOrder: 0, report: { area, reportDate: date } } } as MigrationFile)[0]?.photoOrder).toBe(1);
    expect(domainContexts({ siteManagerReportPhoto: { position: 0, report: { area, type: "WEEKLY", routineWeekStart: date } } } as MigrationFile)[0]?.photoOrder).toBe(1);
  });
  it("uses the urgent report eventDate even when no upload submission is retained", () => {
    expect(domainContexts({ siteManagerReportPhoto: { position: 0, report: { area, type: "URGENT", eventDate: date, routineWeekStart: null } } } as MigrationFile)[0])
      .toMatchObject({ reportDate: "2026-12-18", reportKind: "SM_URGENT", photoOrder: 1 });
  });
});
