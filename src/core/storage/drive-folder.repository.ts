import { randomUUID } from "node:crypto";
import { Prisma, type StoragePurpose } from "@prisma/client";
import { prisma } from "../config/prisma.client.js";

export interface FolderRow {
  id: string; rootDriveFolderId: string; scopeKey: string; projectId: string | null;
  purpose: StoragePurpose | null; driveFolderId: string; parentDriveFolderId: string;
  folderName: string; status: "PLANNED" | "READY" | "BLOCKED"; lastErrorCode: string | null;
  lastVerifiedAt?: Date | null;
}
export interface FolderPlan {
  rootDriveFolderId: string; scopeKey: string; parentDriveFolderId: string;
  folderName: string; projectId?: string; purpose?: StoragePurpose;
}
const COLUMNS = Prisma.sql`id, root_drive_folder_id AS "rootDriveFolderId", scope_key AS "scopeKey",
  project_id AS "projectId", purpose, drive_folder_id AS "driveFolderId", parent_drive_folder_id AS "parentDriveFolderId",
  folder_name AS "folderName", status, last_error_code AS "lastErrorCode", last_verified_at AS "lastVerifiedAt"`;

/** Parameterized SQL permits typechecking before the explicitly gated Prisma generate. */
export class DriveFolderRepository {
  static async find(root: string, scope: string) {
    const rows = await prisma.$queryRaw<FolderRow[]>(Prisma.sql`SELECT ${COLUMNS} FROM drive_folders
      WHERE root_drive_folder_id=${root} AND scope_key=${scope}`);
    return rows[0] ?? null;
  }
  static async plan(input: FolderPlan, driveId: string) {
    const inserted = await prisma.$queryRaw<FolderRow[]>(Prisma.sql`INSERT INTO drive_folders
      (id, root_drive_folder_id, scope_key, project_id, purpose, drive_folder_id, parent_drive_folder_id, folder_name, updated_at)
      VALUES (${randomUUID()}, ${input.rootDriveFolderId}, ${input.scopeKey}, ${input.projectId ?? null},
        ${input.purpose ?? null}::"StoragePurpose", ${driveId}, ${input.parentDriveFolderId}, ${input.folderName}, now())
      ON CONFLICT (root_drive_folder_id, scope_key) DO NOTHING
      RETURNING ${COLUMNS}`);
    return inserted[0] ?? DriveFolderRepository.find(input.rootDriveFolderId, input.scopeKey);
  }
  static async ready(row: FolderRow, actualName: string) {
    const updated = await prisma.$queryRaw<FolderRow[]>(Prisma.sql`UPDATE drive_folders SET status='READY', folder_name=${actualName},
      last_verified_at=now(), last_error_code=NULL, updated_at=now() WHERE id=${row.id} AND status='PLANNED'
      RETURNING ${COLUMNS}`);
    return updated[0] ?? DriveFolderRepository.find(row.rootDriveFolderId, row.scopeKey);
  }
  static async block(row: FolderRow, reason: string) {
    return prisma.$executeRaw(Prisma.sql`UPDATE drive_folders SET status='BLOCKED', last_error_code=${reason},
      updated_at=now() WHERE id=${row.id} AND status=${row.status}::"DriveFolderStatus"`);
  }
  static async verified(row: FolderRow, actualName: string) {
    const updated = await prisma.$queryRaw<FolderRow[]>(Prisma.sql`UPDATE drive_folders
      SET folder_name=${actualName}, last_verified_at=now(), updated_at=now()
      WHERE id=${row.id} AND status='READY' AND drive_folder_id=${row.driveFolderId}
      RETURNING ${COLUMNS}`);
    return updated[0] ?? null;
  }
  static async byDriveId(driveId: string) {
    const rows = await prisma.$queryRaw<FolderRow[]>(Prisma.sql`SELECT ${COLUMNS} FROM drive_folders WHERE drive_folder_id=${driveId}`);
    return rows[0] ?? null;
  }
  static confirmName(row: FolderRow, name: string) {
    return prisma.$executeRaw(Prisma.sql`UPDATE drive_folders SET folder_name=${name}, last_verified_at=now(), updated_at=now()
      WHERE id=${row.id} AND status='READY' AND folder_name=${row.folderName}`);
  }
  static projectRows(root: string, projectId: string) {
    return prisma.$queryRaw<FolderRow[]>(Prisma.sql`SELECT ${COLUMNS} FROM drive_folders
      WHERE root_drive_folder_id=${root} AND project_id=${projectId}`);
  }
  static all(root: string) {
    return prisma.$queryRaw<FolderRow[]>(Prisma.sql`SELECT ${COLUMNS} FROM drive_folders
      WHERE root_drive_folder_id=${root} ORDER BY scope_key`);
  }
  static async assertNamespace(root: string) {
    const rows = await prisma.$queryRaw<{ root: string }[]>(Prisma.sql`
      SELECT root_drive_folder_id AS root FROM drive_folders WHERE root_drive_folder_id<>${root} LIMIT 1`);
    return rows.length === 0;
  }
  static recheck(root: string) {
    return prisma.$executeRaw(Prisma.sql`UPDATE drive_folders SET status='PLANNED', last_error_code=NULL,
      updated_at=now() WHERE root_drive_folder_id=${root} AND status='BLOCKED'`);
  }
}
