import { Prisma, ProjectStatus, Role } from "@prisma/client";
import { ProjectReadService } from "../../../shared/projects/project-read.service.js";
import { BUSINESS_TIMEZONE, parseDateOnlyUtc, toBusinessDateString } from "../../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import {
  assertOwnerProjectAction,
  isProjectCompleted,
  PROJECT_COMPLETED_EDIT_STATUS_FIRST_MESSAGE,
  PROJECT_COMPLETED_READONLY_MESSAGE,
} from "../../../shared/projects/project.helper.js";
import { ProjectRepository } from "../../../shared/projects/project.repository.js";
import type {
  CreateProjectDTO,
  ProjectAccessMeta,
  ProjectDetail,
  ProjectListItem,
  UpdateProjectDTO,
} from "../../../shared/projects/project.type.js";

function assertManagerRole(actor: AuthenticatedUser, message: string): void {
  if (actor.role !== "OWNER" && actor.role !== "ADMIN") {
    throw new ResponseError("FORBIDDEN", message);
  }
}

function sameHolidays(a: number[], b?: number[]): boolean {
  if (!b) return false;
  const setA = new Set(a);
  const setB = new Set(b);
  return setA.size === setB.size && [...setA].every((day) => setB.has(day));
}

function hasOtherFieldChanges(dto: UpdateProjectDTO, existing: ProjectAccessMeta): boolean {
  const curStart = existing.startDate.toISOString().slice(0, 10);
  const curEnd = existing.endDate ? existing.endDate.toISOString().slice(0, 10) : null;
  if (dto.code !== undefined && dto.code !== existing.code) return true;
  if (dto.name !== undefined && dto.name !== existing.name) return true;
  if (dto.location !== undefined && dto.location !== existing.location) return true;
  if (dto.clientName !== undefined && dto.clientName !== existing.clientName) return true;
  if (dto.startDate !== undefined && dto.startDate !== curStart) return true;
  if (dto.endDate !== undefined && dto.endDate !== curEnd) return true;
  if (dto.timezone !== undefined && dto.timezone !== existing.timezone) return true;
  if (dto.routineHolidays !== undefined && !sameHolidays(dto.routineHolidays, existing.routineHolidays)) return true;
  return false;
}

function resolveCompletedProjectUpdate(
  actor: AuthenticatedUser,
  existing: ProjectAccessMeta,
  dto: UpdateProjectDTO,
): Prisma.ProjectUpdateInput {
  const isReopening = dto.status !== undefined && dto.status !== ProjectStatus.SELESAI;
  if (actor.role !== Role.OWNER) {
    if (isReopening) {
      throw new ResponseError(
        "FORBIDDEN",
        "Hanya Owner yang dapat membuka kembali project yang sudah selesai.",
      );
    }
    throw new ResponseError("PROJECT_ALREADY_COMPLETED", PROJECT_COMPLETED_READONLY_MESSAGE);
  }
  if (!isReopening || hasOtherFieldChanges(dto, existing)) {
    throw new ResponseError("PROJECT_ALREADY_COMPLETED", PROJECT_COMPLETED_EDIT_STATUS_FIRST_MESSAGE);
  }
  return { status: dto.status, completedAt: null };
}

function resolveOperationalStartDate(
  existing: ProjectAccessMeta,
  dto: UpdateProjectDTO,
  effectiveEnd: string | null,
  now: Date,
): Date | undefined {
  const isActivating = existing.status === ProjectStatus.PERSIAPAN && dto.status === ProjectStatus.BERJALAN;
  const candidate = isActivating
    ? (dto.operationalStartDate ?? toBusinessDateString(now, BUSINESS_TIMEZONE))
    : (dto.operationalStartDate ?? undefined);
  const effective = candidate ?? existing.operationalStartDate?.toISOString().slice(0, 10);
  if (effectiveEnd && effective && effectiveEnd < effective) {
    throw new ResponseError("INVALID_PROJECT_DATES", "Tanggal selesai project tidak boleh lebih awal dari tanggal mulai berjalan.");
  }
  return candidate ? parseDateOnlyUtc(candidate) : undefined;
}

function buildActiveUpdateData(dto: UpdateProjectDTO, now: Date, operationalStartDate?: Date): Prisma.ProjectUpdateInput {
  return {
    ...(dto.code && { code: dto.code }),
    ...(dto.name && { name: dto.name }),
    ...(dto.location && { location: dto.location }),
    ...(dto.clientName && { clientName: dto.clientName }),
    ...(dto.startDate && { startDate: parseDateOnlyUtc(dto.startDate) }),
    ...(operationalStartDate && { operationalStartDate }),
    ...(dto.endDate !== undefined && { endDate: dto.endDate ? parseDateOnlyUtc(dto.endDate) : null }),
    ...(dto.status && { status: dto.status }),
    ...(dto.status === ProjectStatus.SELESAI && { completedAt: now }),
    ...(dto.timezone && { timezone: dto.timezone }),
    ...(dto.routineHolidays && { routineHolidays: dto.routineHolidays }),
  };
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
      operationalStartDate: dto.status === ProjectStatus.BERJALAN ? parseDateOnlyUtc(dto.startDate) : null,
      endDate: dto.endDate ? parseDateOnlyUtc(dto.endDate) : null,
      status: dto.status,
      timezone: dto.timezone,
      routineHolidays: dto.routineHolidays,
    });
  }

  /** Memperbarui data project serta transisi status SELESAI / reopen khusus OWNER (US-04, BR-12, CR-06.9). */
  static async updateProject(
    actor: AuthenticatedUser,
    id: string,
    dto: UpdateProjectDTO,
    now = new Date(),
  ): Promise<ProjectListItem> {
    assertManagerRole(actor, "Hanya Owner atau Admin yang dapat mengubah project.");
    const existing = await ProjectRepository.findAccessMeta(id);
    if (!existing) throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");

    if (isProjectCompleted(existing)) {
      return ProjectRepository.update(id, resolveCompletedProjectUpdate(actor, existing, dto));
    }
    if (dto.status === ProjectStatus.SELESAI) {
      assertOwnerProjectAction(actor, "Hanya Owner yang dapat menandai project selesai.");
    }
    if (dto.code && dto.code !== existing.code && (await ProjectRepository.findByCode(dto.code, id))) {
      throw new ResponseError("CONFLICT", "Kode project sudah digunakan.");
    }

    const effectiveStart = dto.startDate ?? existing.startDate.toISOString().slice(0, 10);
    const currentEnd = existing.endDate ? existing.endDate.toISOString().slice(0, 10) : null;
    const effectiveEnd = dto.endDate !== undefined ? dto.endDate : currentEnd;
    if (effectiveEnd && effectiveEnd < effectiveStart) throw new ResponseError("INVALID_PROJECT_DATES");
    const operationalStartDate = resolveOperationalStartDate(existing, dto, effectiveEnd, now);

    return ProjectRepository.update(id, buildActiveUpdateData(dto, now, operationalStartDate));
  }
}
