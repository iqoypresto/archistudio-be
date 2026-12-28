import { SUPERVISOR_CONFLICT_MESSAGE } from "../../../shared/guards/area-assignment.guard.js";
import { AreaReadService } from "../../../shared/projects/area-read.service.js";
import { addDaysToDateString, parseDateOnlyUtc } from "../../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../../core/security/express.js";
import { ResponseError } from "../../../core/errors/response-error.util.js";
import { ProjectRepository } from "../../../shared/projects/project.repository.js";
import { UserRepository } from "../members/user.repository.js";
import { assertCanManageArea, assertProjectMutable } from "../../../shared/projects/area.helper.js";
import { AreaRepository } from "../../../shared/projects/area.repository.js";
import type { ActiveAssignmentItem, AreaListItem, AssignSupervisorDTO, AssignmentHistoryItem, CreateAreaDTO, UpdateAreaDTO } from "../../../shared/projects/area.type.js";

/** Memastikan target user berstatus aktif dengan peran Supervisor (BR-05, BR-43). */
async function assertActiveSupervisor(supervisorId: string): Promise<void> {
  const supervisor = await UserRepository.findById(supervisorId);
  if (!supervisor || !supervisor.isActive || supervisor.role !== "SUPERVISOR") {
    throw new ResponseError("SUPERVISOR_NOT_ACTIVE");
  }
}

/** Memastikan target user berstatus aktif dengan peran Site Manager (BR-43). */
async function assertActiveSiteManager(siteManagerId: string): Promise<void> {
  const manager = await UserRepository.findById(siteManagerId);
  if (!manager?.isActive || manager.role !== "SITE_MANAGER") {
    throw new ResponseError("FORBIDDEN", "Akun Site Manager tidak aktif atau role tidak sesuai.");
  }
}

/** Menghitung tanggal berhenti penugasan lama (H-1) & memvalidasi pergantian (BR-08, BR-10). */
function resolvePreviousAssignmentEndDate(
  active: ActiveAssignmentItem | null | undefined,
  dto: AssignSupervisorDTO,
): Date | undefined {
  if (!active) return undefined;

  const currentStartStr = active.startDate.toISOString().slice(0, 10);
  if (dto.effectiveStartDate <= currentStartStr) {
    throw new ResponseError("INVALID_ASSIGNMENT_DATE");
  }
  if (active.supervisorId === dto.supervisorId) {
    throw new ResponseError(
      "CONFLICT",
      "Supervisor tersebut sudah menjadi supervisor aktif pada area ini.",
    );
  }
  return parseDateOnlyUtc(addDaysToDateString(dto.effectiveStartDate, -1));
}

export class AreaService extends AreaReadService {

  /** Membuat Area baru dan menetapkan supervisor aktif awal (US-05, AC-05.1, BR-08, BR-09, BR-13). */
  static async createArea(
    actor: AuthenticatedUser,
    projectId: string,
    dto: CreateAreaDTO,
  ): Promise<AreaListItem> {
    assertCanManageArea(actor, "Hanya Owner atau Admin yang dapat menambahkan area.");

    const project = await ProjectRepository.findAccessMeta(projectId);
    if (!project) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Project tidak ditemukan.");
    }
    assertProjectMutable(project);

    const codeExists = await AreaRepository.findByCodeInProject(projectId, dto.code);
    if (codeExists) {
      throw new ResponseError("CONFLICT", "Kode area sudah digunakan pada project ini.");
    }
    await assertActiveSiteManager(dto.initialSiteManagerId);
    await assertActiveSupervisor(dto.initialSupervisorId);
    const assignedElsewhere = await AreaRepository.findSupervisorAssignmentAt(
      dto.initialSupervisorId,
      parseDateOnlyUtc(dto.startDate),
    );
    if (assignedElsewhere) throw new ResponseError("CONFLICT", SUPERVISOR_CONFLICT_MESSAGE);

    return AreaRepository.createWithInitialAssignment({
      projectId,
      code: dto.code,
      name: dto.name,
      siteManagerId: dto.initialSiteManagerId,
      supervisorId: dto.initialSupervisorId,
      startDate: parseDateOnlyUtc(dto.startDate),
      assignedById: actor.id,
    });
  }

  /** Memperbarui kode atau nama area pada project aktif (US-05, BR-12, BR-13). */
  static async updateArea(
    actor: AuthenticatedUser,
    areaId: string,
    dto: UpdateAreaDTO,
  ): Promise<AreaListItem> {
    assertCanManageArea(actor, "Hanya Owner atau Admin yang dapat mengubah area.");

    const existing = await AreaRepository.findById(areaId);
    if (!existing) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Area tidak ditemukan.");
    }
    assertProjectMutable(existing.project);

    if (dto.code && dto.code !== existing.code) {
      const codeExists = await AreaRepository.findByCodeInProject(
        existing.projectId,
        dto.code,
        areaId,
      );
      if (codeExists) {
        throw new ResponseError("CONFLICT", "Kode area sudah digunakan pada project ini.");
      }
    }

    return AreaRepository.update(areaId, {
      ...(dto.code && { code: dto.code }),
      ...(dto.name && { name: dto.name }),
    });
  }

  /** Menugaskan/mengganti supervisor aktif; Supervisor hanya boleh memegang satu area aktif (BR-43) (US-24, BR-08..BR-10). */
  static async assignSupervisor(
    actor: AuthenticatedUser,
    areaId: string,
    dto: AssignSupervisorDTO,
  ): Promise<ActiveAssignmentItem> {
    assertCanManageArea(actor, "Hanya Owner atau Admin yang dapat menugaskan supervisor.");

    const existing = await AreaRepository.findById(areaId);
    if (!existing) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Area tidak ditemukan.");
    }
    assertProjectMutable(existing.project);
    await assertActiveSupervisor(dto.supervisorId);

    const assignedElsewhere = await AreaRepository.findSupervisorAssignmentAt(
      dto.supervisorId,
      parseDateOnlyUtc(dto.effectiveStartDate),
      areaId,
    );
    if (assignedElsewhere) throw new ResponseError("CONFLICT", SUPERVISOR_CONFLICT_MESSAGE);

    const active = existing.activeAssignment;
    const previousEndDate = resolvePreviousAssignmentEndDate(active, dto);

    return AreaRepository.replaceSupervisorAssignment({
      areaId,
      activeAssignmentId: active?.id,
      previousEndDate,
      newSupervisorId: dto.supervisorId,
      effectiveStartDate: parseDateOnlyUtc(dto.effectiveStartDate),
      assignedById: actor.id,
    });
  }

  /** Mengambil riwayat kronologis penugasan supervisor pada suatu area (US-06, BR-10). */
  static async getAssignmentHistory(
    actor: AuthenticatedUser,
    areaId: string,
  ): Promise<AssignmentHistoryItem[]> {
    assertCanManageArea(actor, "Hanya Owner atau Admin yang dapat melihat riwayat penugasan.");

    const existing = await AreaRepository.findById(areaId);
    if (!existing) {
      throw new ResponseError("RESOURCE_NOT_FOUND", "Area tidak ditemukan.");
    }
    return AreaRepository.findAssignmentHistory(areaId);
  }
}
