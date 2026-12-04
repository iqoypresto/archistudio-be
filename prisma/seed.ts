import "dotenv/config";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import { Prisma, ProjectStatus, Role } from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "../src/configs/prisma-client.config.js";
import { isValidDateOnly } from "../src/helpers/date.helper.js";
import { cancelAndDeleteDriveUpload } from "../src/utils/storage/drive-cleanup.adapter.js";
import { decryptDriveSessionUri } from "../src/utils/storage/drive-session.crypto.js";
import {
  seedRichDailyReports,
  seedRichPayments,
  seedRichSiteManagerAndExpenses,
  type SeedContext,
} from "./seed-e2e-data.js";

type Db = Prisma.TransactionClient;
type PendingDriveFile = {
  storedFileId: string;
  driveFileId: string | null;
  sessionUriCiphertext: string | null;
  sizeBytes: number;
};

const MANIFEST_PATH = path.resolve(".local-backups/client-seed-drive-cleanup.json");
const accounts = [
  { username: "client_owner", name: "Demo Klien - Owner", phone: "081199900001", role: Role.OWNER, jobTitle: "Owner" },
  { username: "client_admin", name: "Demo Klien - Admin", phone: "081199900002", role: Role.ADMIN, jobTitle: "Admin Proyek" },
  { username: "client_manager", name: "Demo Klien - Site Manager", phone: "081199900003", role: Role.SITE_MANAGER, jobTitle: "Site Manager" },
  { username: "client_supervisor", name: "Demo Klien - Supervisor A", phone: "081199900004", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
  { username: "client_supervisor2", name: "Demo Klien - Supervisor B", phone: "081199900005", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
  { username: "client_supervisor3", name: "Demo Klien - Supervisor C", phone: "081199900006", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
  { username: "client_supervisor4", name: "Demo Klien - Supervisor D", phone: "081199900007", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
] as const;

function dateOffset(date: Date, days: number): Date {
  return new Date(date.getTime() + days * 86_400_000);
}

function seedConfig() {
  if (process.env.NODE_ENV !== "development" && process.env.NODE_ENV !== "test") {
    throw new Error("Reset seed hanya boleh dijalankan pada NODE_ENV development atau test.");
  }
  const password = process.env.CLIENT_DEMO_PASSWORD;
  if (!password || password.length < 8 || password.length > 100) {
    throw new Error("Set CLIENT_DEMO_PASSWORD sepanjang 8–100 karakter sebelum reset seed.");
  }
  const reportDateString = process.env.CLIENT_DEMO_REPORT_DATE || new Date().toISOString().slice(0, 10);
  if (!isValidDateOnly(reportDateString)) {
    throw new Error("CLIENT_DEMO_REPORT_DATE harus berupa tanggal valid YYYY-MM-DD.");
  }
  const reportDate = new Date(`${reportDateString}T00:00:00.000Z`);
  return { password, reportDate, reportDateString, oldDate: dateOffset(reportDate, -14) };
}

function idOf(users: Map<string, string>, username: string): string {
  const id = users.get(username);
  if (!id) throw new Error(`Akun demo ${username} tidak ditemukan.`);
  return id;
}

async function loadPendingFiles(): Promise<PendingDriveFile[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
    if (!Array.isArray(parsed)) throw new Error("Manifest pembersihan Drive tidak valid.");
    return parsed as PendingDriveFile[];
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === "ENOENT") return [];
    throw error;
  }
}

async function savePendingFiles(files: PendingDriveFile[]): Promise<void> {
  if (files.length === 0) {
    await unlink(MANIFEST_PATH).catch((error: NodeJS.ErrnoException) => {
      if (error.code !== "ENOENT") throw error;
    });
    return;
  }
  await mkdir(path.dirname(MANIFEST_PATH), { recursive: true });
  await writeFile(MANIFEST_PATH, JSON.stringify(files, null, 2), { encoding: "utf8", mode: 0o600 });
}

async function captureDriveFiles(): Promise<PendingDriveFile[]> {
  const saved = await loadPendingFiles();
  const rows = await prisma.storedFile.findMany({
    select: { id: true, driveFileId: true, sizeBytes: true, uploadSession: { select: { sessionUriCiphertext: true } } },
  });
  const byId = new Map(saved.map((file) => [file.storedFileId, file]));
  for (const row of rows) {
    if (!row.driveFileId && !row.uploadSession?.sessionUriCiphertext) continue;
    byId.set(row.id, {
      storedFileId: row.id,
      driveFileId: row.driveFileId,
      sessionUriCiphertext: row.uploadSession?.sessionUriCiphertext ?? null,
      sizeBytes: row.sizeBytes,
    });
  }
  const files = [...byId.values()];
  await savePendingFiles(files);
  return files;
}

async function cleanupDriveFiles(files: PendingDriveFile[]): Promise<number> {
  const remaining: PendingDriveFile[] = [];
  for (const file of files) {
    try {
      await cancelAndDeleteDriveUpload({
        sessionUri: file.sessionUriCiphertext ? decryptDriveSessionUri(file.sessionUriCiphertext) : null,
        driveFileId: file.driveFileId,
        sizeBytes: file.sizeBytes,
      });
    } catch {
      remaining.push(file);
    }
  }
  await savePendingFiles(remaining);
  return files.length - remaining.length;
}

async function createAreaWithAssignments(
  db: Db,
  input: { projectId: string; code: string; name: string; supervisorId: string; siteManagerId: string; ownerId: string; startDate: Date; endDate?: Date },
): Promise<string> {
  const area = await db.area.create({ data: { projectId: input.projectId, code: input.code, name: input.name } });
  await db.areaAssignment.create({
    data: { areaId: area.id, supervisorId: input.supervisorId, assignedById: input.ownerId, startDate: input.startDate, endDate: input.endDate ?? null },
  });
  await db.siteManagerAssignment.create({
    data: { areaId: area.id, siteManagerId: input.siteManagerId, assignedById: input.ownerId, startDate: input.startDate, endDate: input.endDate ?? null },
  });
  return area.id;
}

async function createProjectsAndAreas(db: Db, users: Map<string, string>, reportDate: Date, oldDate: Date) {
  const ownerId = idOf(users, "client_owner");
  const managerId = idOf(users, "client_manager");

  const active = await db.project.create({
    data: { code: "CLIENT26", name: "Demo Klien - Renovasi Kantor", location: "Jakarta Selatan", clientName: "PT Klien Demo", startDate: oldDate, status: ProjectStatus.BERJALAN, timezone: "Asia/Jakarta", routineHolidays: [0] },
  });
  const activeA = await createAreaWithAssignments(db, { projectId: active.id, code: "A", name: "Area Struktur", supervisorId: idOf(users, "client_supervisor"), siteManagerId: managerId, ownerId, startDate: oldDate });
  const activeB = await createAreaWithAssignments(db, { projectId: active.id, code: "B", name: "Area Finishing", supervisorId: idOf(users, "client_supervisor2"), siteManagerId: managerId, ownerId, startDate: oldDate });

  const lateProject = await db.project.create({
    data: { code: "CLIENT26-LATE", name: "Demo Klien - Proyek Berjalan B", location: "Jakarta Barat", clientName: "PT Klien Demo", startDate: oldDate, status: ProjectStatus.BERJALAN, timezone: "Asia/Jakarta", routineHolidays: [0] },
  });
  const lateA = await createAreaWithAssignments(db, { projectId: lateProject.id, code: "A", name: "Area Interior", supervisorId: idOf(users, "client_supervisor3"), siteManagerId: managerId, ownerId, startDate: oldDate });

  const prepProject = await db.project.create({
    data: { code: "VLA26", name: "Villa Tropis Ubud", location: "Gianyar, Bali", clientName: "Ibu Nadia", startDate: dateOffset(reportDate, 5), status: ProjectStatus.PERSIAPAN, timezone: "Asia/Makassar", routineHolidays: [0] },
  });
  const prepA = await createAreaWithAssignments(db, { projectId: prepProject.id, code: "A", name: "Area Pondasi", supervisorId: idOf(users, "client_supervisor4"), siteManagerId: managerId, ownerId, startDate: dateOffset(reportDate, 5) });

  const archiveStart = dateOffset(reportDate, -61);
  const archived = await db.project.create({
    data: { code: "CLIENT26-ARSIP", name: "Demo Klien - Proyek Selesai", location: "Jakarta Pusat", clientName: "PT Klien Demo", startDate: archiveStart, endDate: oldDate, status: ProjectStatus.SELESAI, completedAt: dateOffset(reportDate, -3), timezone: "Asia/Jakarta", routineHolidays: [0] },
  });
  await createAreaWithAssignments(db, { projectId: archived.id, code: "A", name: "Area Selesai", supervisorId: idOf(users, "client_supervisor"), siteManagerId: managerId, ownerId, startDate: archiveStart, endDate: oldDate });

  return {
    projects: { activeId: active.id, lateId: lateProject.id, prepId: prepProject.id, archiveId: archived.id },
    areas: { activeA, activeB, lateA, prepA },
  };
}

function appTableNames(): string[] {
  return Prisma.dmmf.datamodel.models.map((model) => model.dbName ?? model.name);
}

async function resetAndSeed(passwordHash: string, reportDate: Date, oldDate: Date): Promise<number> {
  const tableNames = appTableNames();
  if (!tableNames.includes("users") || !tableNames.includes("stored_files") || tableNames.length < 24) {
    throw new Error("Daftar tabel aplikasi tidak sesuai skema Prisma; reset dibatalkan.");
  }
  const quotedTables = tableNames.map((name) => `"${name.replaceAll('"', '""')}"`).join(", ");
  return prisma.$transaction(async (db) => {
    await db.$executeRawUnsafe(`TRUNCATE TABLE ${quotedTables} RESTART IDENTITY`);
    const users = new Map<string, string>();
    for (const account of accounts) {
      const user = await db.user.create({ data: { ...account, passwordHash } });
      users.set(account.username, user.id);
    }
    const { projects, areas } = await createProjectsAndAreas(db, users, reportDate, oldDate);
    const ctx: SeedContext = { users, projects, areas, reportDate, oldDate };
    const reportCount = await seedRichDailyReports(db, ctx);
    await seedRichPayments(db, idOf(users, "client_owner"), reportDate, oldDate);
    await seedRichSiteManagerAndExpenses(db, ctx);
    return reportCount;
  }, { maxWait: 30_000, timeout: 120_000 });
}

async function main() {
  const { password, reportDate, reportDateString, oldDate } = seedConfig();
  const passwordHash = await bcrypt.hash(password, 10);
  const pendingFiles = await captureDriveFiles();
  const reportCount = await resetAndSeed(passwordHash, reportDate, oldDate);
  const deletedFiles = await cleanupDriveFiles(pendingFiles);
  process.stdout.write(`Reset seed E2E selesai untuk ${reportDateString}: 6 akun, 4 proyek, 5 area, ${reportCount} laporan harian, 4 laporan SM, 6 pengeluaran, 4 freelance, 6 agent (UNPAID/CICILAN+VOID/LUNAS), 4 comms.\n`);
  process.stdout.write(`File Drive lama dibersihkan: ${deletedFiles}.\n`);
  process.stdout.write(`Akun: ${accounts.map((account) => account.username).join(", ")}\n`);
}

main().catch((error: unknown) => {
  process.stderr.write(`Reset seed gagal: ${String(error)}\n`);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
