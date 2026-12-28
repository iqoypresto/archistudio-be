import { projectSelect } from "./project-query.helper.js";
import { ProjectReadRepository } from "./project-read.repository.js";
import { Prisma, ProjectStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import type { ProjectListItem } from "./project.type.js";
import { DriveStorageJobRepository } from "../storage/drive-storage-job.repository.js";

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
    operationalStartDate?: Date | null;
    endDate?: Date | null;
    status: ProjectStatus;
    timezone: string;
    routineHolidays: number[];
  }): Promise<ProjectListItem> {
    return prisma.$transaction(async (tx) => {
      const project = await tx.project.create({
        data: { ...data, operationalStartDate: data.operationalStartDate ?? null, endDate: data.endDate ?? null },
        select: projectSelect,
      });
      await DriveStorageJobRepository.enqueueGlobalIfNeeded(tx);
      await DriveStorageJobRepository.enqueue(tx, project.id);
      return project;
    });
  }

  /** Memperbarui master data project (US-04, BR-07, BR-11, CR-06.9). */
  static async update(id: string, data: Prisma.ProjectUpdateInput): Promise<ProjectListItem> {
    return prisma.$transaction(async (tx) => {
      const project = await tx.project.update({ where: { id }, data, select: projectSelect });
      if (data.code !== undefined || data.name !== undefined) await DriveStorageJobRepository.enqueue(tx, project.id);
      return project;
    });
  }
}
