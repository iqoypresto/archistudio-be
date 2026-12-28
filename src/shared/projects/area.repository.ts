import { AreaReadRepository } from "./area-read.repository.js";
import { assertSupervisorAvailable, lockAreaAssignment } from "../guards/area-assignment.guard.js";
import { prisma } from "../../core/config/prisma.client.js";
import { areaSelect, assignmentSelect, formatArea, type RawAreaItem } from "./area.helper.js";
import type { ActiveAssignmentItem, AreaListItem } from "./area.type.js";

export class AreaRepository extends AreaReadRepository {

  /** Transaksi atomik: Membuat Area baru beserta penugasan aktif awal (US-05, BR-08, BR-09, BR-13). */
  static async createWithInitialAssignment(data: {
    projectId: string;
    code: string;
    name: string;
    siteManagerId: string;
    supervisorId: string;
    startDate: Date;
    assignedById: string;
  }): Promise<AreaListItem> {
    return prisma.$transaction(async (tx) => {
      await assertSupervisorAvailable(tx, data.supervisorId, data.startDate);
      const area = await tx.area.create({
        data: { projectId: data.projectId, code: data.code, name: data.name },
      });

      const assignment = await tx.areaAssignment.create({
        data: {
          areaId: area.id,
          supervisorId: data.supervisorId,
          startDate: data.startDate,
          endDate: null,
          assignedById: data.assignedById,
        },
        select: assignmentSelect,
      });

      const siteManagerAssignment = await tx.siteManagerAssignment.create({
        data: {
          areaId: area.id,
          siteManagerId: data.siteManagerId,
          startDate: data.startDate,
          endDate: null,
          assignedById: data.assignedById,
        },
        select: {
          id: true,
          siteManagerId: true,
          startDate: true,
          endDate: true,
          siteManager: { select: { id: true, name: true } },
        },
      });

      return {
        id: area.id,
        projectId: area.projectId,
        code: area.code,
        name: area.name,
        createdAt: area.createdAt,
        updatedAt: area.updatedAt,
        activeAssignment: assignment as ActiveAssignmentItem,
        activeSiteManagerAssignment: siteManagerAssignment,
      };
    });
  }

  /** Memperbarui data area (kode / nama). */
  static async update(
    areaId: string,
    data: { code?: string; name?: string },
  ): Promise<AreaListItem> {
    const updated = await prisma.area.update({
      where: { id: areaId },
      data,
      select: areaSelect,
    });
    return formatArea(updated as RawAreaItem);
  }

  /** Transaksi atomik: Menugaskan/mengganti supervisor aktif tanpa mengubah laporan lama (BR-08..BR-10). */
  static async replaceSupervisorAssignment(data: {
    areaId: string;
    activeAssignmentId?: string;
    previousEndDate?: Date;
    newSupervisorId: string;
    effectiveStartDate: Date;
    assignedById: string;
  }): Promise<ActiveAssignmentItem> {
    return prisma.$transaction(async (tx) => {
      await assertSupervisorAvailable(tx, data.newSupervisorId, data.effectiveStartDate, data.areaId);
      await lockAreaAssignment(tx, data.areaId, data.activeAssignmentId);
      if (data.activeAssignmentId && data.previousEndDate) {
        await tx.areaAssignment.update({
          where: { id: data.activeAssignmentId },
          data: { endDate: data.previousEndDate },
        });
      }

      const created = await tx.areaAssignment.create({
        data: {
          areaId: data.areaId,
          supervisorId: data.newSupervisorId,
          startDate: data.effectiveStartDate,
          endDate: null,
          assignedById: data.assignedById,
        },
        select: assignmentSelect,
      });

      return created as ActiveAssignmentItem;
    });
  }
}
