import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Request, Response } from "express";
import { Prisma, ReportStatus, Role, SiteManagerReportType } from "@prisma/client";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { DashboardController } from "../src/workspaces/office/dashboard/dashboard.controller.js";
import { DashboardService } from "../src/workspaces/office/dashboard/dashboard.service.js";
import { DashboardOverviewRepository } from "../src/workspaces/office/dashboard/dashboard-overview.repository.js";
import { DashboardRepository } from "../src/workspaces/office/dashboard/dashboard.repository.js";
import { SiteManagerSessionRepository, lockManagerSession } from "../src/shared/site-manager-reports/site-manager-session.repository.js";
import * as managerWrite from "../src/shared/site-manager-reports/site-manager-write.repository.js";
import type { OverviewAggregateRow } from "../src/workspaces/office/dashboard/dashboard-overview.helper.js";
import type { ManagerReportContext } from "../src/shared/site-manager-reports/site-manager-write.repository.js";

const database = vi.hoisted(() => ({
  query: vi.fn(),
  transaction: vi.fn(),
  projectCount: vi.fn(),
  areaFindMany: vi.fn(),
  reportFindMany: vi.fn(),
  storedFileFindMany: vi.fn(),
  storedFileUpdateMany: vi.fn(),
  submissionFindFirst: vi.fn(),
  submissionFindUnique: vi.fn(),
  submissionCreate: vi.fn(),
  submissionUpdate: vi.fn(),
  siteManagerReportFindUnique: vi.fn(),
  siteManagerReportFindFirst: vi.fn(),
  driveSessionUpdateMany: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    $queryRaw: database.query,
    $transaction: database.transaction,
    project: { count: database.projectCount },
    area: { findMany: database.areaFindMany },
    dailyReport: { findMany: database.reportFindMany },
    storedFile: { findMany: database.storedFileFindMany, updateMany: database.storedFileUpdateMany },
    siteManagerReportSubmission: { findFirst: database.submissionFindFirst, findUnique: database.submissionFindUnique, create: database.submissionCreate, update: database.submissionUpdate },
    siteManagerReport: { findUnique: database.siteManagerReportFindUnique, findFirst: database.siteManagerReportFindFirst },
    driveUploadSession: { updateMany: database.driveSessionUpdateMany },
  },
}));

type TxFixture = {
  $queryRaw: ReturnType<typeof vi.fn>;
  siteManagerReportSubmission: { findFirst: ReturnType<typeof vi.fn>; findUnique: ReturnType<typeof vi.fn>; create: ReturnType<typeof vi.fn>; update: ReturnType<typeof vi.fn> };
  siteManagerReport: { findUnique: ReturnType<typeof vi.fn>; findFirst: ReturnType<typeof vi.fn> };
  storedFile: { findMany: ReturnType<typeof vi.fn>; updateMany: ReturnType<typeof vi.fn> };
  driveUploadSession: { updateMany: ReturnType<typeof vi.fn> };
};

function makeTx(): TxFixture {
  return {
    $queryRaw: vi.fn(),
    siteManagerReportSubmission: { findFirst: vi.fn(), findUnique: vi.fn(), create: vi.fn(), update: vi.fn() },
    siteManagerReport: { findUnique: vi.fn(), findFirst: vi.fn() },
    storedFile: { findMany: vi.fn(), updateMany: vi.fn() },
    driveUploadSession: { updateMany: vi.fn() },
  };
}

function useTransaction(tx: TxFixture): void {
  database.transaction.mockImplementation(async (callback) => await (callback as (client: TxFixture) => Promise<unknown>)(tx));
}

function overview(overrides: Partial<OverviewAggregateRow> = {}): OverviewAggregateRow {
  return {
    running_projects: 3, preparing_projects: 2, completed_projects: 5, archived_manual_projects: 1,
    areas_without_site_manager: 2, total_active_users: 10, inactive_users: 3, owner_count: 1, admin_count: 2,
    site_manager_count: 3, supervisor_count: 4, unassigned_areas: 2, inactive_supervisor_areas: 1,
    comms_in_count: 4, comms_out_count: 6, drawings_count: 7, documents_count: 8,
    unpaid_count: 9, total_unpaid_amount: new Prisma.Decimal("1234.567"), overdue_unpaid_count: 2,
    freelance_unpaid_count: 5, agent_unpaid_count: 4, ...overrides,
  };
}

function managerContext(overrides: Partial<ManagerReportContext> = {}): ManagerReportContext {
  return { authorId: "manager-1", areaId: "area-1", type: SiteManagerReportType.URGENT, weekStart: null,
    eventDate: new Date("2026-01-10T00:00:00Z"), ...overrides };
}

const response = () => ({ status: vi.fn().mockReturnThis(), json: vi.fn().mockReturnThis() }) as unknown as Response;
const request = (query: Record<string, unknown>, user?: { role: Role }) => ({ query, user }) as unknown as Request;

beforeEach(() => {
  database.query.mockReset().mockResolvedValue([]);
  database.transaction.mockReset();
  database.projectCount.mockReset().mockResolvedValue(0);
  database.areaFindMany.mockReset().mockResolvedValue([]);
  database.reportFindMany.mockReset().mockResolvedValue([]);
  database.storedFileFindMany.mockReset().mockResolvedValue([]);
  database.storedFileUpdateMany.mockReset().mockResolvedValue({ count: 0 });
  database.submissionFindFirst.mockReset().mockResolvedValue(null);
  database.submissionFindUnique.mockReset().mockResolvedValue(null);
  database.submissionCreate.mockReset().mockResolvedValue({ id: "session-1" });
  database.submissionUpdate.mockReset().mockResolvedValue({ count: 1 });
  database.siteManagerReportFindUnique.mockReset().mockResolvedValue(null);
  database.siteManagerReportFindFirst.mockReset().mockResolvedValue(null);
  database.driveSessionUpdateMany.mockReset().mockResolvedValue({ count: 0 });
});
afterEach(() => vi.restoreAllMocks());

describe("office dashboard controller", () => {
  it("validates summary requests, forwards role scope, and returns service results/errors", async () => {
    const result = { metrics: { totalProjects: 3 } };
    const getSummary = vi.spyOn(DashboardService, "getSummary").mockResolvedValue(result as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(response() as never);
    await expect(DashboardController.getSummary(request({ statusFilter: "LATE" }, { role: Role.OWNER }), response())).resolves.toBeUndefined();
    expect(getSummary).toHaveBeenCalledWith(expect.objectContaining({ statusFilter: "LATE" }), expect.any(Date), Role.OWNER);
    expect(ok).toHaveBeenCalledWith(expect.anything(), "Data ringkasan dashboard berhasil diambil", result);
    await expect(DashboardController.getSummary(request({ date: "not-a-date" }), response())).rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    getSummary.mockRejectedValueOnce(new Error("summary unavailable"));
    await expect(DashboardController.getSummary(request({}), response())).rejects.toThrow("summary unavailable");
  });

  it("returns supervisor lateness plus computed summary and validates date ordering", async () => {
    const rows = [{ supervisorId: "sup-1", supervisorName: "Ayu", totalReports: 4, onTimeReports: 3, lateReports: 1, onTimePercentage: 75 }];
    vi.spyOn(DashboardService, "getSupervisorLateness").mockResolvedValue(rows as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(response() as never);
    await expect(DashboardController.getSupervisorLateness(request({ tier: "FAIR" }), response())).resolves.toBeUndefined();
    expect(ok).toHaveBeenCalledWith(expect.anything(), "Rekap keterlambatan supervisor berhasil diambil", rows,
      { summary: { totalSubmitted: 4, avgRate: 75, needsAttentionCount: 0 } });
    await expect(DashboardController.getSupervisorLateness(request({ dateFrom: "2026-03-02", dateTo: "2026-03-01" }), response()))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
  });
});

describe("dashboard overview and data repositories", () => {
  it("maps owner and non-owner overview rows and builds matching aggregate SQL", async () => {
    const now = new Date("2026-02-10T12:00:00Z");
    database.query.mockResolvedValueOnce([overview()]);
    const owner = await DashboardOverviewRepository.getSystemOverview(true, now);
    expect(owner.projects).toMatchObject({ running: 3, preparing: 2, completed: 5, archivedManual: 1, areasWithoutSiteManager: 2 });
    expect(owner.payments).toMatchObject({ unpaidCount: 9, totalUnpaidAmount: 1234.57, overdueUnpaidCount: 2, freelanceUnpaidCount: 5, agentUnpaidCount: 4 });
    expect(owner.recentActivity.documentsCount).toBe(8);
    const ownerQuery = database.query.mock.calls[0]?.[0];
    expect(ownerQuery.sql).toContain("CROSS JOIN (");
    expect(ownerQuery.sql).toContain("FROM payment_records");
    expect(ownerQuery.values).toContain(now);

    database.query.mockResolvedValueOnce([overview({ documents_count: null, unpaid_count: null, total_unpaid_amount: null, overdue_unpaid_count: null, freelance_unpaid_count: null, agent_unpaid_count: null })]);
    const admin = await DashboardOverviewRepository.getSystemOverview(false, now);
    expect(admin.payments).toBeNull();
    expect(admin.recentActivity.documentsCount).toBeNull();
    expect(admin.recentActivity.days).toBe(7);
    const adminQuery = database.query.mock.calls[1]?.[0];
    expect(adminQuery.sql).toContain("NULL::numeric AS total_unpaid_amount");
    expect(adminQuery.sql).not.toContain("FROM payment_records");

    const overviewSpy = vi.spyOn(DashboardOverviewRepository, "getSystemOverview").mockResolvedValue(owner as never);
    await expect(DashboardRepository.getSystemOverview(false, now)).resolves.toEqual(owner);
    expect(overviewSpy).toHaveBeenCalledWith(false, now);
  });

  it("builds active-area predicates for project/date scopes and report date overrides", async () => {
    database.query.mockResolvedValueOnce([{ id: "assignment-1" }]);
    database.areaFindMany.mockResolvedValueOnce([{ id: "area-1" }]);
    const now = new Date("2026-02-10T12:00:00Z");
    const explicit = await DashboardRepository.findActiveAreasWithDetails("project-1", "2026-02-09", now, new Date("2026-02-08T00:00:00Z"));
    expect(explicit).toEqual([{ id: "area-1" }]);
    expect(database.query.mock.calls[0]?.[0].sql).toContain("aa.start_date <= ?::date");
    expect(database.query.mock.calls[0]?.[0].values).toContain("project-1");
    expect(database.areaFindMany.mock.calls[0]?.[0].where.project.id).toBe("project-1");
    expect(database.areaFindMany.mock.calls[0]?.[0].select.reports.where.reportDate).toEqual(new Date("2026-02-08T00:00:00Z"));
    expect(database.areaFindMany.mock.calls[0]?.[0].select.assignments.where.id.in).toEqual(["assignment-1"]);

    database.query.mockResolvedValueOnce([]);
    await DashboardRepository.findActiveAreasWithDetails();
    expect(database.query.mock.calls[1]?.[0].sql).toContain("AT TIME ZONE");
    expect(database.areaFindMany.mock.calls[1]?.[0].where.project).not.toHaveProperty("id");
    expect(database.areaFindMany.mock.calls[1]?.[0].select.reports.where).toBeUndefined();
    expect(database.areaFindMany.mock.calls[1]?.[0].select.assignments.where.id.in).toEqual([]);
  });

  it("reads project counts and submitted report ranges with omitted/partial date bounds", async () => {
    database.projectCount.mockResolvedValueOnce(3).mockResolvedValueOnce(1);
    await expect(DashboardRepository.countActiveProjects()).resolves.toBe(3);
    await expect(DashboardRepository.countActiveProjects("project-1")).resolves.toBe(1);
    expect(database.projectCount.mock.calls[1]?.[0].where.id).toBe("project-1");

    await DashboardRepository.findSubmittedReportsForLateness({});
    expect(database.reportFindMany.mock.calls[0]?.[0].where).not.toHaveProperty("reportDate");
    await DashboardRepository.findSubmittedReportsForLateness({ projectId: "project-1", dateFrom: new Date("2026-01-01T00:00:00Z") });
    expect(database.reportFindMany.mock.calls[1]?.[0].where).toMatchObject({
      status: ReportStatus.SUBMITTED,
      area: { project: { id: "project-1" } },
      reportDate: { gte: new Date("2026-01-01T00:00:00Z") },
    });
    await DashboardRepository.findSubmittedReportsForLateness({ dateTo: new Date("2026-01-31T00:00:00Z") });
    expect(database.reportFindMany.mock.calls[2]?.[0].where.reportDate).toEqual({ lte: new Date("2026-01-31T00:00:00Z") });
  });

  it("propagates SQL and ORM errors from dashboard repository calls", async () => {
    database.query.mockRejectedValueOnce(new Error("overview query failed"));
    await expect(DashboardOverviewRepository.getSystemOverview(false)).rejects.toThrow("overview query failed");
    database.projectCount.mockRejectedValueOnce(new Error("project query failed"));
    await expect(DashboardRepository.countActiveProjects()).rejects.toThrow("project query failed");
  });
});

describe("site manager report sessions", () => {
  it("reads upload files and owned sessions with author scoping", async () => {
    database.storedFileFindMany.mockResolvedValueOnce([{ id: "file-1" }]);
    await expect(SiteManagerSessionRepository.files("report-1", "manager-1")).resolves.toEqual([{ id: "file-1" }]);
    expect(database.storedFileFindMany.mock.calls[0]?.[0].where).toEqual({ targetId: "report-1", targetType: "SITE_MANAGER_REPORT", uploadedById: "manager-1", status: "READY" });
    database.submissionFindFirst.mockResolvedValueOnce({ id: "session-1", authorId: "manager-1" });
    await expect(SiteManagerSessionRepository.owned("session-1", "manager-1")).resolves.toMatchObject({ id: "session-1" });
    expect(database.submissionFindFirst.mock.calls[0]?.[0].where).toEqual({ id: "session-1", authorId: "manager-1" });
  });

  it("initializes a new event session and rejects existing or weekly duplicate reports", async () => {
    const area = { id: "area-1", code: "A1", name: "Structure" };
    const tx = makeTx();
    useTransaction(tx);
    vi.spyOn(managerWrite, "assertManagerWrite").mockResolvedValue(area as never);
    const context = managerContext();
    tx.siteManagerReportSubmission.findUnique.mockResolvedValue(null);
    tx.siteManagerReport.findUnique.mockResolvedValue(null);
    tx.siteManagerReportSubmission.create.mockResolvedValue({ id: "session-1", ...context });
    await expect(SiteManagerSessionRepository.initialize("report-1", context)).resolves.toMatchObject({ id: "session-1", area });
    expect(tx.siteManagerReportSubmission.create.mock.calls[0]?.[0].data).toMatchObject({ id: "report-1", reportId: "report-1", authorId: "manager-1", areaId: "area-1" });

    const existingReportTx = makeTx();
    existingReportTx.siteManagerReportSubmission.findUnique.mockResolvedValue(null);
    existingReportTx.siteManagerReport.findUnique.mockResolvedValue({ id: "report-1" });
    useTransaction(existingReportTx);
    await expect(SiteManagerSessionRepository.initialize("report-1", context)).rejects.toMatchObject({ code: "SM_SUBMISSION_CONFLICT" });

    const weeklyTx = makeTx();
    weeklyTx.siteManagerReportSubmission.findUnique.mockResolvedValue(null);
    weeklyTx.siteManagerReport.findUnique.mockResolvedValue(null);
    weeklyTx.siteManagerReport.findFirst.mockResolvedValue({ id: "prior-weekly-report" });
    useTransaction(weeklyTx);
    await expect(SiteManagerSessionRepository.initialize("report-2", managerContext({ type: SiteManagerReportType.WEEKLY, weekStart: new Date("2026-01-05T00:00:00Z"), eventDate: null })))
      .rejects.toMatchObject({ code: "SITE_MANAGER_WEEKLY_REPORT_EXISTS" });

    const weeklyCreateTx = makeTx();
    weeklyCreateTx.siteManagerReportSubmission.findUnique.mockResolvedValue(null);
    weeklyCreateTx.siteManagerReport.findUnique.mockResolvedValue(null);
    weeklyCreateTx.siteManagerReport.findFirst.mockResolvedValue(null);
    weeklyCreateTx.siteManagerReportSubmission.create.mockResolvedValue({ id: "weekly-session", status: "OPEN" });
    useTransaction(weeklyCreateTx);
    await expect(SiteManagerSessionRepository.initialize("report-3", managerContext({ type: SiteManagerReportType.WEEKLY, weekStart: new Date("2026-01-05T00:00:00Z"), eventDate: null })))
      .resolves.toMatchObject({ id: "weekly-session", area });
  });

  it("reuses matching active/submitted sessions and rejects conflicting or expired sessions", async () => {
    const area = { id: "area-1" };
    const context = managerContext({ type: SiteManagerReportType.WEEKLY, weekStart: new Date("2026-01-05T00:00:00Z"), eventDate: null });
    const matching = { id: "session-1", reportId: "report-1", authorId: context.authorId, areaId: context.areaId, type: context.type,
      weekStart: context.weekStart, eventDate: null, expiresAt: new Date(Date.now() + 60_000), status: "OPEN" };
    const tx = makeTx();
    tx.siteManagerReportSubmission.findUnique.mockResolvedValue(matching);
    useTransaction(tx);
    vi.spyOn(managerWrite, "assertManagerWrite").mockResolvedValue(area as never);
    await expect(SiteManagerSessionRepository.initialize("report-1", context)).resolves.toMatchObject({ ...matching, area });
    tx.siteManagerReportSubmission.findUnique.mockResolvedValue({ ...matching, expiresAt: new Date(Date.now() - 1) });
    await expect(SiteManagerSessionRepository.initialize("report-1", context)).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    tx.siteManagerReportSubmission.findUnique.mockResolvedValue({ ...matching, areaId: "other" });
    await expect(SiteManagerSessionRepository.initialize("report-1", context)).rejects.toMatchObject({ code: "SM_SUBMISSION_CONFLICT" });
    tx.siteManagerReportSubmission.findUnique.mockResolvedValue({ ...matching, status: "SUBMITTED", expiresAt: new Date(Date.now() - 1) });
    await expect(SiteManagerSessionRepository.initialize("report-1", context)).resolves.toMatchObject({ status: "SUBMITTED" });

    const inputVariants: Array<[ManagerReportContext, Record<string, unknown>]> = [
      [context, { ...matching, authorId: "other-manager" }],
      [context, { ...matching, type: SiteManagerReportType.URGENT }],
      [context, { ...matching, weekStart: new Date("2026-01-12T00:00:00Z") }],
      [managerContext(), { ...matching, type: SiteManagerReportType.URGENT, weekStart: null, eventDate: new Date("2026-01-11T00:00:00Z") }],
    ];
    for (const [input, prior] of inputVariants) {
      tx.siteManagerReportSubmission.findUnique.mockResolvedValueOnce(prior);
      await expect(SiteManagerSessionRepository.initialize("report-1", input)).rejects.toMatchObject({ code: "SM_SUBMISSION_CONFLICT" });
    }
    tx.siteManagerReportSubmission.findUnique.mockResolvedValueOnce({ ...matching, status: "FINALIZING" });
    await expect(SiteManagerSessionRepository.initialize("report-1", context)).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
  });

  it("requires a valid owned open session before asserting manager write scope", async () => {
    vi.spyOn(managerWrite, "assertManagerWrite").mockResolvedValue({ id: "area-1" } as never);
    database.submissionFindFirst.mockResolvedValueOnce(null);
    await expect(SiteManagerSessionRepository.assertUpload("session-1", "manager-1", "area-1")).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    database.submissionFindFirst.mockResolvedValueOnce({ id: "session-1", reportId: "other", areaId: "area-1", authorId: "manager-1", status: "OPEN", expiresAt: new Date(Date.now() + 1000) });
    await expect(SiteManagerSessionRepository.assertUpload("session-1", "manager-1", "area-1")).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    database.submissionFindFirst.mockResolvedValueOnce({ id: "session-1", reportId: "session-1", areaId: "other", authorId: "manager-1", status: "OPEN", expiresAt: new Date(Date.now() + 1000) });
    await expect(SiteManagerSessionRepository.assertUpload("session-1", "manager-1", "area-1")).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    database.submissionFindFirst.mockResolvedValueOnce({ id: "session-1", reportId: "session-1", areaId: "area-1", authorId: "manager-1", status: "SUBMITTED", expiresAt: new Date(Date.now() + 1000) });
    await expect(SiteManagerSessionRepository.assertUpload("session-1", "manager-1", "area-1")).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    database.submissionFindFirst.mockResolvedValueOnce({ id: "session-1", reportId: "session-1", areaId: "area-1", authorId: "manager-1", status: "OPEN", expiresAt: new Date(Date.now() - 1) });
    await expect(SiteManagerSessionRepository.assertUpload("session-1", "manager-1", "area-1")).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
    database.submissionFindFirst.mockResolvedValueOnce({ id: "session-1", reportId: "session-1", areaId: "area-1", authorId: "manager-1", status: "OPEN", expiresAt: new Date(Date.now() + 1000) });
    useTransaction(makeTx());
    await expect(SiteManagerSessionRepository.assertUpload("session-1", "manager-1", "area-1")).resolves.toMatchObject({ id: "session-1" });
    expect(managerWrite.assertManagerWrite).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ id: "session-1" }));
  });

  it("cancels open sessions, queues their unattached files, and rejects missing/finalizing sessions", async () => {
    const missing = makeTx();
    missing.siteManagerReportSubmission.findFirst.mockResolvedValue(null);
    useTransaction(missing);
    await expect(SiteManagerSessionRepository.cancel("missing", "manager-1")).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });

    for (const status of ["SUBMITTED", "FINALIZING"]) {
      const final = makeTx();
      final.siteManagerReportSubmission.findFirst.mockResolvedValue({ id: "session-1", reportId: "report-1", status });
      useTransaction(final);
      await expect(SiteManagerSessionRepository.cancel("session-1", "manager-1")).rejects.toMatchObject({ code: "SM_SESSION_INVALID" });
      expect(final.siteManagerReportSubmission.update).not.toHaveBeenCalled();
    }

    const active = makeTx();
    active.siteManagerReportSubmission.findFirst.mockResolvedValue({ id: "session-1", reportId: "report-1", status: "OPEN" });
    active.storedFile.findMany.mockResolvedValue([{ id: "file-1" }, { id: "file-2" }]);
    active.storedFile.updateMany.mockResolvedValue({ count: 2 });
    active.driveUploadSession.updateMany.mockResolvedValue({ count: 2 });
    useTransaction(active);
    await expect(SiteManagerSessionRepository.cancel("session-1", "manager-1")).resolves.toEqual({ status: "CANCELLED" });
    expect(active.siteManagerReportSubmission.update).toHaveBeenCalledWith({ where: { id: "session-1" }, data: { status: "CANCELLED" } });
    expect(active.storedFile.updateMany.mock.calls[0]?.[0].where.id.in).toEqual(["file-1", "file-2"]);
    expect(active.driveUploadSession.updateMany.mock.calls[0]?.[0].where.storedFileId.in).toEqual(["file-1", "file-2"]);
  });

  it("locks the requested manager report row", async () => {
    const tx = makeTx();
    await lockManagerSession(tx as never, "report-1");
    expect(tx.$queryRaw.mock.calls[0]?.[0].values).toContain("report-1");
    expect(tx.$queryRaw.mock.calls[0]?.[0].sql).toContain("FOR UPDATE");
  });
});
