import { projectSelect } from "./project-query.helper.js";
import { ProjectReadRepository } from "./project-read.repository.js";
import { Prisma, ProjectStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import type { ProjectListItem } from "./project.type.js";

export class ProjectRepository extends ProjectReadRepository {

  /** Mencari project aktif berdasarkan kode unik (BR-13). */
  static async findByCode(code: string, excludeId?: string): Promise<boolean> {
    const count = await prisma.project.count({
      where: { code, deletedAt: null, ...(excludeId && { id: { not: excludeId } }) },
    });
    return count > 0;
  }

  /** Menyimpan master data project baru (US-04, BR-07, BR-11, BR-13). */
  static async create(data: {
    code: string;
    name: string;
    location: string;
    clientName: string;
    startDate: Date;
    endDate?: Date | null;
    status: ProjectStatus;
    timezone: string;
    routineHolidays: number[];
  }): Promise<ProjectListItem> {
    return prisma.project.create({
      data: { ...data, endDate: data.endDate ?? null },
      select: projectSelect,
    });
  }

  /** Memperbarui master data project (US-04, BR-07, BR-11). */
  static async update(id: string, data: Prisma.ProjectUpdateInput): Promise<ProjectListItem> {
    return prisma.project.update({ where: { id }, data, select: projectSelect });
  }

  /** Menandai project SELESAI dan otomatis masuk Archive berdasarkan completedAt (US-22, BR-12, BR-39). */
  static async markCompleted(id: string, completedAt: Date): Promise<ProjectListItem> {
    return prisma.project.update({
      where: { id },
      data: { status: ProjectStatus.SELESAI, completedAt, archivedAt: null },
      select: projectSelect,
    });
  }

  /** Mengarsipkan project secara manual tanpa menghapus permanen (US-22, BR-39). */
  static async markArchived(id: string, archivedAt: Date): Promise<ProjectListItem> {
    return prisma.project.update({
      where: { id },
      data: { archivedAt },
      select: projectSelect,
    });
  }

  /** Memulihkan project dari Archive ke status PERSIAPAN atau BERJALAN (US-22, BR-39). */
  static async restoreProject(id: string, status: ProjectStatus): Promise<ProjectListItem> {
    return prisma.project.update({
      where: { id },
      data: { status, completedAt: null, archivedAt: null },
      select: projectSelect,
    });
  }
}
