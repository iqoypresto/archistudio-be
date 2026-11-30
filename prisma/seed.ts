import "dotenv/config";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  CommsDirection,
  PaymentStatus,
  PayeeType,
  Prisma,
  ProjectStatus,
  Role,
} from "@prisma/client";
import bcrypt from "bcryptjs";
import { prisma } from "../src/configs/prisma-client.config.js";
import { isValidDateOnly } from "../src/helpers/date.helper.js";
import { cancelAndDeleteDriveUpload } from "../src/utils/storage/drive-cleanup.adapter.js";
import { decryptDriveSessionUri } from "../src/utils/storage/drive-session.crypto.js";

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
  const reportDateString = process.env.CLIENT_DEMO_REPORT_DATE || "2026-12-01";
  if (!isValidDateOnly(reportDateString)) {
    throw new Error("CLIENT_DEMO_REPORT_DATE harus berupa tanggal valid YYYY-MM-DD.");
  }
  const reportDate = new Date(`${reportDateString}T00:00:00.000Z`);
  return { password, reportDate, reportDateString, oldDate: dateOffset(reportDate, -11) };
}

function idOf(users: Map<string, string>, username: string): string {
  const id = users.get(username);
  if (!id) throw new Error(`Akun demo ${username} tidak ditemukan.`);
  return id;
}

async function loadPendingFiles(): Promise<PendingDriveFile[]> {
  try {
    const parsed: unknown = JSON.parse(await readFile(MANIFEST_PATH, "utf8"));
    if (!Array.isArray(parsed) || !parsed.every((item) =>
      item && typeof item === "object" && typeof item.storedFileId === "string" &&
      (item.driveFileId === null || typeof item.driveFileId === "string") &&
      (item.sessionUriCiphertext === null || typeof item.sessionUriCiphertext === "string") &&
      Number.isInteger(item.sizeBytes))) {
      throw new Error("Manifest pembersihan Drive tidak valid.");
    }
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
    select: {
      id: true,
      driveFileId: true,
      sizeBytes: true,
      uploadSession: { select: { sessionUriCiphertext: true } },
    },
  });
  const byId = new Map(saved.map((file) => [file.storedFileId, file]));
  for (const row of rows) {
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
  if (remaining.length > 0) {
    throw new Error(`${remaining.length} file Drive belum berhasil dibersihkan; daftar retry tersimpan di ${MANIFEST_PATH}.`);
  }
  return files.length;
}

async function createAccounts(db: Db, passwordHash: string): Promise<Map<string, string>> {
  const users = new Map<string, string>();
  for (const account of accounts) {
    const user = await db.user.create({ data: { ...account, passwordHash } });
    users.set(account.username, user.id);
  }
  return users;
}

async function createArea(db: Db, projectId: string, code: string, name: string, supervisorId: string, ownerId: string, startDate: Date, endDate?: Date) {
  const area = await db.area.create({ data: { projectId, code, name } });
  await db.areaAssignment.create({
    data: { areaId: area.id, supervisorId, assignedById: ownerId, startDate, endDate: endDate ?? null },
  });
}

async function createProjects(db: Db, users: Map<string, string>, reportDate: Date, oldDate: Date) {
  const ownerId = idOf(users, "client_owner");
  const managerId = idOf(users, "client_manager");
  const active = await db.project.create({
    data: {
      code: "CLIENT26", name: "Demo Klien - Renovasi Kantor", location: "Jakarta Selatan",
      clientName: "Klien Demo", startDate: reportDate, status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta", routineHolidays: [0], siteManagerId: managerId,
    },
  });
  await createArea(db, active.id, "A", "Area Struktur", idOf(users, "client_supervisor"), ownerId, reportDate);
  await createArea(db, active.id, "B", "Area Interior", managerId, ownerId, reportDate);
  await createArea(db, active.id, "C", "Area Finishing", idOf(users, "client_supervisor2"), ownerId, reportDate);

  const overdue = await db.project.create({
    data: {
      code: "CLIENT26-LATE", name: "Demo Klien - Proyek Tertunggak", location: "Jakarta Barat",
      clientName: "Klien Demo", startDate: oldDate, status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta", routineHolidays: [0], siteManagerId: managerId,
    },
  });
  await createArea(db, overdue.id, "A", "Area Tertunggak", idOf(users, "client_supervisor2"), ownerId, oldDate);

  const archiveStart = dateOffset(reportDate, -61);
  const archived = await db.project.create({
    data: {
      code: "CLIENT26-ARSIP", name: "Demo Klien - Proyek Selesai", location: "Jakarta Pusat",
      clientName: "Klien Demo", startDate: archiveStart, endDate: oldDate,
      status: ProjectStatus.SELESAI, completedAt: dateOffset(reportDate, -3),
      timezone: "Asia/Jakarta", routineHolidays: [0],
    },
  });
  await createArea(db, archived.id, "A", "Area Selesai", idOf(users, "client_supervisor"), ownerId, archiveStart, oldDate);
  return active.id;
}

async function createPayments(db: Db, ownerId: string, reportDate: Date, oldDate: Date) {
  const freelance = await db.externalPayee.create({ data: { type: PayeeType.FREELANCE, name: "Demo Klien - Teknisi Freelance" } });
  const agent = await db.externalPayee.create({ data: { type: PayeeType.AGENT, name: "Demo Klien - Agen Material" } });
  await db.paymentRecord.create({
    data: {
      payeeId: freelance.id, status: PaymentStatus.UNPAID, amount: new Prisma.Decimal("1250000.00"),
      recordDate: oldDate, dueDate: dateOffset(reportDate, -4), createdById: ownerId,
    },
  });
  await db.paymentRecord.create({
    data: {
      payeeId: agent.id, status: PaymentStatus.PAID, amount: new Prisma.Decimal("2750000.00"),
      recordDate: dateOffset(reportDate, -2), createdById: ownerId,
    },
  });
}

async function createComms(db: Db, projectId: string, ownerId: string, adminId: string, reportDate: Date) {
  await db.commsEntry.create({
    data: {
      projectId, entryDate: reportDate, direction: CommsDirection.INBOUND,
      subject: "Permintaan jadwal pekerjaan", note: "Contoh pesan masuk untuk uji daftar dan pencarian.",
      createdById: ownerId,
    },
  });
  await db.commsEntry.create({
    data: {
      projectId, entryDate: reportDate, direction: CommsDirection.OUTBOUND,
      subject: "Konfirmasi jadwal pekerjaan", note: "Contoh pesan keluar untuk uji penyuntingan.",
      createdById: adminId,
    },
  });
}

function appTableNames(): string[] {
  return Prisma.dmmf.datamodel.models.map((model) => model.dbName ?? model.name);
}

async function resetAndSeed(passwordHash: string, reportDate: Date, oldDate: Date): Promise<void> {
  const tableNames = appTableNames();
  if (!tableNames.includes("users") || !tableNames.includes("stored_files") || tableNames.length < 20) {
    throw new Error("Daftar tabel aplikasi tidak sesuai skema Prisma; reset dibatalkan.");
  }
  const quotedTables = tableNames.map((name) => `"${name.replaceAll('"', '""')}"`).join(", ");
  await prisma.$transaction(async (db) => {
    await db.$executeRawUnsafe(`TRUNCATE TABLE ${quotedTables} RESTART IDENTITY`);
    const users = await createAccounts(db, passwordHash);
    const projectId = await createProjects(db, users, reportDate, oldDate);
    await createPayments(db, idOf(users, "client_owner"), reportDate, oldDate);
    await createComms(db, projectId, idOf(users, "client_owner"), idOf(users, "client_admin"), reportDate);
  }, { maxWait: 30_000, timeout: 120_000 });
}

async function main() {
  const { password, reportDate, reportDateString, oldDate } = seedConfig();
  const passwordHash = await bcrypt.hash(password, 10);
  const pendingFiles = await captureDriveFiles();
  await resetAndSeed(passwordHash, reportDate, oldDate);
  databaseResetComplete = true;
  const deletedFiles = await cleanupDriveFiles(pendingFiles);
  process.stdout.write(`Reset seed selesai untuk tanggal ${reportDateString}: 5 akun, 3 proyek, 5 area, 2 penerima pembayaran, 2 pembayaran, 2 Comms.\n`);
  process.stdout.write(`File Drive lama dibersihkan: ${deletedFiles}. Laporan dan file demo baru diisi lewat aplikasi.\n`);
  process.stdout.write(`Akun: ${accounts.map((account) => account.username).join(", ")}\n`);
  process.stdout.write("Password dari CLIENT_DEMO_PASSWORD; nilai tidak dicetak.\n");
}

let databaseResetComplete = false;
main().catch((error: unknown) => {
  const prefix = databaseResetComplete
    ? "DB sudah di-reset, tetapi pembersihan Drive belum selesai"
    : "Reset seed gagal sebelum data DB diganti";
  process.stderr.write(`${prefix}: ${String(error)}\n`);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
