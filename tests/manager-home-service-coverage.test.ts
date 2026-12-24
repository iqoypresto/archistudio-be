import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { FieldBootstrapService } from "../src/shared/field-home/field-bootstrap.service.js";
import { SiteManagerReportService } from "../src/workspaces/fields/site-manager/reports/site-manager-report.service.js";
import { ManagerProjectRepository } from "../src/workspaces/fields/site-manager/projects/manager-project.repository.js";
import { ManagerHomeService } from "../src/workspaces/fields/site-manager/home/manager-home.service.js";

vi.mock("../src/shared/field-home/field-bootstrap.service.js", () => ({ FieldBootstrapService: { getForUser: vi.fn() } }));
vi.mock("../src/workspaces/fields/site-manager/reports/site-manager-report.service.js", () => ({ SiteManagerReportService: { obligations: vi.fn() } }));
vi.mock("../src/workspaces/fields/site-manager/projects/manager-project.repository.js", () => ({ ManagerProjectRepository: { counts: vi.fn() } }));

const manager: AuthenticatedUser = {
  id: "sm-1", role: Role.SITE_MANAGER, username: "sm", name: "Manager", jobTitle: "Site Manager",
};
const owner = { ...manager, id: "owner-1", role: Role.OWNER };
const project = (id: string, name = id) => ({ id, code: `C-${id}`, name, status: "BERJALAN" });
const area = (id: string, projectValue: ReturnType<typeof project>, supervisorId?: string) => ({
  area: { id, project: projectValue },
  supervisor: supervisorId ? { id: supervisorId } : null,
});
const bootstrap = (areas: ReturnType<typeof area>[], generatedAt = "2026-12-22T10:30:00.000Z") => ({
  role: "SITE_MANAGER", generatedAt, areas, expenseAreas: [], expenseProjects: [],
});

beforeEach(() => vi.resetAllMocks());
afterEach(() => {
  vi.restoreAllMocks();
  vi.useRealTimers();
});

describe("ManagerHomeService.managed", () => {
  it("rejects non-Site-Managers before reading bootstrap data", async () => {
    await expect(ManagerHomeService.managed(owner)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(FieldBootstrapService.getForUser).not.toHaveBeenCalled();
  });

  it("groups areas by project and counts distinct and unassigned supervisors", async () => {
    const p1 = project("p1", "Alpha");
    const p2 = project("p2", "Beta");
    const data = bootstrap([area("a1", p1, "sup-1"), area("a2", p1, "sup-1"), area("a3", p2)]);
    vi.mocked(FieldBootstrapService.getForUser).mockResolvedValue(data as never);

    await expect(ManagerHomeService.managed(manager)).resolves.toMatchObject({
      projects: [
        { id: "p1", areaCount: 2, supervisorCount: 1, unassignedSupervisorCount: 0 },
        { id: "p2", areaCount: 1, supervisorCount: 0, unassignedSupervisorCount: 1 },
      ],
      areas: data.areas,
    });
    expect(FieldBootstrapService.getForUser).toHaveBeenCalledWith(manager.id, Role.SITE_MANAGER);
  });
});

describe("ManagerHomeService.get and list", () => {
  it("builds a short home summary and marks pending reports from either missing counter", async () => {
    const projects = Array.from({ length: 4 }, (_, i) => project(`p${i + 1}`, `Project ${i + 1}`));
    vi.mocked(FieldBootstrapService.getForUser).mockResolvedValue(bootstrap(projects.map((p, i) => area(`a${i + 1}`, p))) as never);
    vi.mocked(SiteManagerReportService.obligations).mockResolvedValueOnce({ summary: { currentWeekMissing: 1, overdueMissing: 0 } } as never)
      .mockResolvedValueOnce({ summary: { currentWeekMissing: 0, overdueMissing: 2 } } as never)
      .mockResolvedValueOnce({ summary: { currentWeekMissing: 0, overdueMissing: 0 } } as never);

    const first = await ManagerHomeService.get(manager);
    const second = await ManagerHomeService.get(manager);
    const clear = await ManagerHomeService.get(manager);
    expect(first.businessDate).toBe("2026-12-22");
    expect(first.projects).toHaveLength(3);
    expect(first.summary).toEqual({ projectCount: 4, areaCount: 4, hasPendingReports: true });
    expect(second.summary.hasPendingReports).toBe(true);
    expect(clear.summary.hasPendingReports).toBe(false);
  });

  it("returns a paginated project slice and valid empty metadata", async () => {
    const projects = Array.from({ length: 5 }, (_, i) => project(`p${i + 1}`, `Project ${i + 1}`));
    vi.mocked(FieldBootstrapService.getForUser).mockResolvedValue(bootstrap(projects.map((p, i) => area(`a${i + 1}`, p))) as never);

    await expect(ManagerHomeService.list(manager, { page: 2, pageSize: 2 })).resolves.toEqual({
      data: [
        { id: "p3", code: "C-p3", name: "Project 3", status: "BERJALAN", areaCount: 1, supervisorCount: 0, unassignedSupervisorCount: 1 },
        { id: "p4", code: "C-p4", name: "Project 4", status: "BERJALAN", areaCount: 1, supervisorCount: 0, unassignedSupervisorCount: 1 },
      ],
      meta: { page: 2, pageSize: 2, totalItems: 5, totalPages: 3, hasNextPage: true, hasPreviousPage: true },
    });

    vi.mocked(FieldBootstrapService.getForUser).mockResolvedValue(bootstrap([]) as never);
    await expect(ManagerHomeService.list(manager, { page: 1, pageSize: 20 })).resolves.toMatchObject({
      data: [], meta: { totalItems: 0, totalPages: 0, hasNextPage: false, hasPreviousPage: false },
    });
  });
});

describe("ManagerHomeService.project", () => {
  it("rejects a project outside the manager's areas and merges counts for an accessible project", async () => {
    vi.mocked(FieldBootstrapService.getForUser).mockResolvedValue(bootstrap([area("a1", project("p1"))]) as never);
    await expect(ManagerHomeService.project(manager, "p2")).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    expect(ManagerProjectRepository.counts).not.toHaveBeenCalled();

    vi.mocked(ManagerProjectRepository.counts).mockResolvedValue({ openIssues: 3 } as never);
    await expect(ManagerHomeService.project(manager, "p1")).resolves.toMatchObject({ id: "p1", openIssues: 3 });
    expect(ManagerProjectRepository.counts).toHaveBeenCalledWith("p1");
  });
});
