import { Role } from "@prisma/client";
import { ProjectReadService } from "../../../shared/projects/project-read.service.js";
import { parseDateOnlyUtc } from "../../../core/time/business-date.js";

import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { assertOwnerProjectAction, assertProjectNotArchived, isProjectInArchive, mapToArchivedProjectItem } from "../../../shared/projects/project.helper.js";
import { ProjectRepository } from "../../../shared/projects/project.repository.js";
import type { ArchivedProjectItem, CreateProjectDTO, GetArchiveQuery, ProjectDetail, ProjectListItem, RestoreProjectDTO, UpdateProjectDTO } from "../../../shared/projects/project.type.js";

function assertManagerRole(actor: AuthenticatedUser, message: string): void {
  if (actor.role !== "OWNER" && actor.role !== "ADMIN") {
    throw new ResponseError("FORBIDDEN", message);
  }
}

export class ProjectService extends ProjectReadService {
  /** Mengambil detail project sambil menyembunyikan jumlah Document Out dari non-OWNER (BR-34). */
  static override async getProjectById(actor: AuthenticatedUser, id: string): Promise<ProjectDetail> {
    const project = await super.getProjectById(actor, id);
    if (actor.role !== Role.OWNER && project._count && "documents" in project._count) {
      const sanitizedCount = { ...project._count };
      delete sanitizedCount.documents;
      return { ...project, _count: sanitizedCount };
    }
    return project;
  }

  /** Mengambil daftar Archive Project (SELESAI & arsip manual) untuk OWNER/ADMIN (US-22, BR-39). */
  static async getArchivedProjects(
    actor: AuthenticatedUser,
    query: GetArchiveQuery,
  ): Promise<ArchivedProjectItem[]> {
    assertManagerRole(actor, "Hanya Owner atau Admin yang dapat melihat Archive Project.");
    const projects = await ProjectRepository.findArchived(query.search);
    const mapped = projects
      .map(mapToArchivedProjectItem)
      .sort((a, b) => b.archivedActionAt.getTime() - a.archivedActionAt.getTime());

    return mapped.filter(item => (!query.year || item.archiveYear === query.year) &&
      (!query.archiveType || query.archiveType === "ALL" || item.archiveType === query.archiveType));
  }

  /** Membuat master project baru (US-04, AC-04.1, BR-07, BR-11, BR-13, BR-41). */
  static async createProject(
    actor: AuthenticatedUser,
    dto: CreateProjectDTO,
  ): Promise<ProjectListItem> {
    assertManagerRole(actor, "Hanya Owner atau Admin yang dapat membuat project.");
    if (dto.endDate && dto.endDate < dto.startDate) throw new ResponseError("INVALID_PROJECT_DATES");
    if (await ProjectRepository.findByCode(dto.code)) {
      throw new ResponseError("CONFLICT", "Kode project sudah digunakan.");
    }
    return ProjectRepository.create({
      code: dto.code,
      name: dto.name,
      location: dto.location,
      clientName: dto.clientName,
      startDate: parseDateOnlyUtc(dto.startDate),
      endDate: dto.endDate ? parseDateOnlyUtc(dto.endDate) : null,
      status: dto.status,
      timezone: dto.timezone,
      routineHolidays: dto.routineHolidays,
    });
  }

  /** Memperbarui data project aktif (US-04, BR-07, BR-11, BR-12, BR-39, BR-41). */
  static async updateProject(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateProjectDTO,
  ): Promise<ProjectListItem> {
    assertManagerRole(actor, "Hanya Owner atau Admin yang dapat mengubah project.");
    const existing = await ProjectRepository.findAccessMeta(id);
    if (!existing) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    assertProjectNotArchived(existing);

    if (dto.code && dto.code !== existing.code && (await ProjectRepository.findByCode(dto.code, id))) {
      throw new ResponseError("CONFLICT", "Kode project sudah digunakan.");
    }

    const effectiveStart = dto.startDate ?? existing.startDate.toISOString().slice(0, 10);
    const currentEnd = existing.endDate ? existing.endDate.toISOString().slice(0, 10) : null;
    const effectiveEnd = dto.endDate !== undefined ? dto.endDate : currentEnd;
    if (effectiveEnd && effectiveEnd < effectiveStart) throw new ResponseError("INVALID_PROJECT_DATES");

    return ProjectRepository.update(id, {
      ...(dto.code && { code: dto.code }),
      ...(dto.name && { name: dto.name }),
      ...(dto.location && { location: dto.location }),
      ...(dto.clientName && { clientName: dto.clientName }),
      ...(dto.startDate && { startDate: parseDateOnlyUtc(dto.startDate) }),
      ...(dto.endDate !== undefined && { endDate: dto.endDate ? parseDateOnlyUtc(dto.endDate) : null }),
      ...(dto.status && { status: dto.status }),
      ...(dto.timezone && { timezone: dto.timezone }),
      ...(dto.routineHolidays && { routineHolidays: dto.routineHolidays }),
    });
  }

  /** Menandai project SELESAI & otomatis masuk Archive menurut tahun tindakan (US-22, BR-12, BR-39). */
  static async completeProject(
    actor: AuthenticatedUser,
    id: string,
    now = new Date(),
  ): Promise<ProjectListItem> {
    assertOwnerProjectAction(actor, "Hanya Owner yang dapat menandai project selesai.");
    const existing = await ProjectRepository.findAccessMeta(id);
    if (!existing) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    assertProjectNotArchived(existing);
    return ProjectRepository.markCompleted(id, now);
  }

  /** Mengarsipkan project secara manual oleh Owner (US-22, BR-39). */
  static async archiveProject(
    actor: AuthenticatedUser,
    id: string,
    now = new Date(),
  ): Promise<ProjectListItem> {
    assertOwnerProjectAction(actor, "Hanya Owner yang dapat mengarsipkan project.");
    const existing = await ProjectRepository.findAccessMeta(id);
    if (!existing) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    assertProjectNotArchived(existing);
    return ProjectRepository.markArchived(id, now);
  }

  /** Memulihkan project dari Archive ke status PERSIAPAN atau BERJALAN oleh Owner (US-22, BR-39). */
  static async restoreProject(
    actor: AuthenticatedUser,
    id: string,
    dto: RestoreProjectDTO,
  ): Promise<ProjectListItem> {
    assertOwnerProjectAction(actor, "Hanya Owner yang dapat memulihkan project dari Archive.");
    const existing = await ProjectRepository.findAccessMeta(id);
    if (!existing) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    if (!isProjectInArchive(existing)) {
      throw new ResponseError("CONFLICT", "Project tidak sedang berada di Archive.");
    }
    return ProjectRepository.restoreProject(id, dto.status);
  }
}
