import { toBusinessDateString } from "../../../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { FieldBootstrapService } from "../../../../shared/field-home/field-bootstrap.service.js";
import { SiteManagerReportService } from "../reports/site-manager-report.service.js";
import { ManagerProjectRepository } from "../projects/manager-project.repository.js";
function summary(project: Awaited<ReturnType<typeof ManagerHomeService.managed>>["projects"][number]) {
  return { id: project.id, code: project.code, name: project.name, status: project.status, areaCount: project.areaCount,
    supervisorCount: project.supervisorCount, unassignedSupervisorCount: project.unassignedSupervisorCount };
}
export class ManagerHomeService {
  static async managed(user: AuthenticatedUser) {
    if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN");
    const bootstrap = await FieldBootstrapService.getForUser(user.id, user.role);
    const projects = [...new Map(bootstrap.areas.map(a => [a.area.project.id, a.area.project])).values()].map(project => {
      const areas = bootstrap.areas.filter(a => a.area.project.id === project.id);
      return { ...project, areaCount: areas.length, supervisorCount: new Set(areas.flatMap(a => a.supervisor ? [a.supervisor.id] : [])).size,
        unassignedSupervisorCount: areas.filter(a => !a.supervisor).length, areas };
    });
    return { ...bootstrap, projects };
  }
  static async get(user: AuthenticatedUser) {
    const [managed, obligations] = await Promise.all([ManagerHomeService.managed(user), SiteManagerReportService.obligations(user)]);
    return { ...managed, projects: managed.projects.slice(0, 3).map(summary), businessDate: toBusinessDateString(new Date(managed.generatedAt)),
      summary: { projectCount: managed.projects.length, areaCount: managed.areas.length, hasPendingReports: obligations.summary.currentWeekMissing > 0 || obligations.summary.overdueMissing > 0 } };
  }
  static async list(user: AuthenticatedUser, query: { page: number; pageSize: number }) {
    const { projects } = await ManagerHomeService.managed(user);
    const { page, pageSize } = query;
    return { data: projects.slice((page - 1) * pageSize, page * pageSize).map(summary),
      meta: { page, pageSize, totalItems: projects.length, totalPages: Math.ceil(projects.length / pageSize),
        hasNextPage: page * pageSize < projects.length, hasPreviousPage: page > 1 } };
  }
  static async project(user: AuthenticatedUser, id: string) {
    const { projects } = await ManagerHomeService.managed(user);
    const project = projects.find(p => p.id === id);
    if (!project) throw new ResponseError("RESOURCE_NOT_FOUND");
    return { ...project, ...await ManagerProjectRepository.counts(id) };
  }
}
