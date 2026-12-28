import { ProjectStatus } from "@prisma/client";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";

export const PROJECT_COMPLETED_READONLY_MESSAGE =
  "Project sudah berstatus selesai dan bersifat baca saja.";

export const PROJECT_COMPLETED_EDIT_STATUS_FIRST_MESSAGE =
  "Project sudah berstatus selesai dan bersifat baca saja. Ubah status terlebih dahulu untuk mengedit data project.";

export function isProjectCompleted(project: { status: ProjectStatus }): boolean {
  return project.status === ProjectStatus.SELESAI;
}

/** Mengambil tanggal mulai efektif kewajiban laporan/dashboard (Alternatif D). */
export function effectiveProjectStartDate(project: {
  startDate: Date;
  operationalStartDate?: Date | null;
}): Date {
  return project.operationalStartDate ?? project.startDate;
}

export function assertProjectRunning(
  project: { status: ProjectStatus },
  message = "Project masih berstatus persiapan dan belum menerima laporan atau pengeluaran baru.",
): void {
  if (project.status === ProjectStatus.SELESAI) {
    throw new ResponseError("PROJECT_ALREADY_COMPLETED");
  }
  if (project.status !== ProjectStatus.BERJALAN) {
    throw new ResponseError("PROJECT_NOT_RUNNING", message);
  }
}

/** Memastikan aksi transisi status SELESAI / reopen hanya dilakukan oleh OWNER (CR-06.9). */
export function assertOwnerProjectAction(actor: AuthenticatedUser, message: string): void {
  if (actor.role !== "OWNER") {
    throw new ResponseError("FORBIDDEN", message);
  }
}

/** Menolak mutasi pada project yang berstatus SELESAI (BR-12, CR-06.9). */
export function assertProjectNotCompleted(
  project: { status: ProjectStatus },
  message = PROJECT_COMPLETED_READONLY_MESSAGE,
): void {
  if (isProjectCompleted(project)) {
    throw new ResponseError("PROJECT_ALREADY_COMPLETED", message);
  }
}
