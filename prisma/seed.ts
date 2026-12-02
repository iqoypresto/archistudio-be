import "dotenv/config";
import { mkdir, readFile, unlink, writeFile } from "node:fs/promises";
import path from "node:path";
import {
  CommsDirection,
  PayeeType,
  PaymentStatus,
  Prisma,
  ProjectStatus,
  Role,
  StoragePurpose,
  StorageTargetType,
  StoredFileStatus,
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
  { username: "client_supervisor3", name: "Demo Klien - Supervisor C", phone: "081199900006", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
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

async function createAreaWithAssignments(
  db: Db,
  input: {
    projectId: string;
    code: string;
    name: string;
    supervisorId: string;
    siteManagerId: string;
    ownerId: string;
    startDate: Date;
    endDate?: Date;
  },
) {
  const area = await db.area.create({ data: { projectId: input.projectId, code: input.code, name: input.name } });
  await db.areaAssignment.create({
    data: {
      areaId: area.id,
      supervisorId: input.supervisorId,
      assignedById: input.ownerId,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
    },
  });
  await db.siteManagerAssignment.create({
    data: {
      areaId: area.id,
      siteManagerId: input.siteManagerId,
      assignedById: input.ownerId,
      startDate: input.startDate,
      endDate: input.endDate ?? null,
    },
  });
}

async function createProjects(db: Db, users: Map<string, string>, reportDate: Date, oldDate: Date) {
  const ownerId = idOf(users, "client_owner");
  const managerId = idOf(users, "client_manager");
  const active = await db.project.create({
    data: {
      code: "CLIENT26", name: "Demo Klien - Renovasi Kantor", location: "Jakarta Selatan",
      clientName: "Klien Demo", startDate: reportDate, status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta", routineHolidays: [0],
    },
  });
  await createAreaWithAssignments(db, {
    projectId: active.id, code: "A", name: "Area Struktur",
    supervisorId: idOf(users, "client_supervisor"), siteManagerId: managerId, ownerId, startDate: reportDate,
  });
  await createAreaWithAssignments(db, {
    projectId: active.id, code: "B", name: "Area Finishing",
    supervisorId: idOf(users, "client_supervisor2"), siteManagerId: managerId, ownerId, startDate: reportDate,
  });

  const lateProject = await db.project.create({
    data: {
      code: "CLIENT26-LATE", name: "Demo Klien - Proyek Berjalan B", location: "Jakarta Barat",
      clientName: "Klien Demo", startDate: oldDate, status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta", routineHolidays: [0],
    },
  });
  await createAreaWithAssignments(db, {
    projectId: lateProject.id, code: "A", name: "Area Interior",
    supervisorId: idOf(users, "client_supervisor3"), siteManagerId: managerId, ownerId, startDate: oldDate,
  });

  const archiveStart = dateOffset(reportDate, -61);
  const archived = await db.project.create({
    data: {
      code: "CLIENT26-ARSIP", name: "Demo Klien - Proyek Selesai", location: "Jakarta Pusat",
      clientName: "Klien Demo", startDate: archiveStart, endDate: oldDate,
      status: ProjectStatus.SELESAI, completedAt: dateOffset(reportDate, -3),
      timezone: "Asia/Jakarta", routineHolidays: [0],
    },
  });
  await createAreaWithAssignments(db, {
    projectId: archived.id, code: "A", name: "Area Selesai",
    supervisorId: idOf(users, "client_supervisor"), siteManagerId: managerId, ownerId,
    startDate: archiveStart, endDate: oldDate,
  });
  return active.id;
}

async function createSeedProofFile(db: Db, payeeId: string, ownerId: string, fileName: string, uploadedAt: Date) {
  return db.storedFile.create({
    data: {
      driveFileId: null,
      driveFolderId: "seed-fixture",
      purpose: StoragePurpose.PAYMENT_PROOF,
      targetType: StorageTargetType.PAYEE,
      targetId: payeeId,
      fileName,
      mimeType: "image/jpeg",
      sizeBytes: 120_000,
      status: StoredFileStatus.READY,
      uploadedById: ownerId,
      uploadedAt,
    },
  });
}

async function createPayments(db: Db, ownerId: string, reportDate: Date, oldDate: Date) {
  const freelance = await db.externalPayee.create({
    data: { type: PayeeType.FREELANCE, name: "Demo Klien - Teknisi Freelance", phone: "081200000101" },
  });
  await db.paymentRecord.create({
    data: {
      payeeId: freelance.id, status: PaymentStatus.UNPAID, amount: new Prisma.Decimal("1250000.00"),
      recordDate: oldDate, dueDate: dateOffset(reportDate, -4), createdById: ownerId,
    },
  });

  // 1. Agent Belum Dibayar
  const agentUnpaid = await db.externalPayee.create({
    data: { type: PayeeType.AGENT, name: "Demo Klien - Agen Belum Dibayar", phone: "081200001001" },
  });
  await db.agentContract.create({
    data: { payeeId: agentUnpaid.id, contractAmount: 15_000_000n, createdById: ownerId },
  });

  // 2. Agent Sebagian Dibayar + Catatan Pribadi Owner
  const agentPartial = await db.externalPayee.create({
    data: { type: PayeeType.AGENT, name: "Demo Klien - Agen Cicilan", phone: "081200001002" },
  });
  const partialContract = await db.agentContract.create({
    data: { payeeId: agentPartial.id, contractAmount: 20_000_000n, createdById: ownerId },
  });
  const proofPartial = await createSeedProofFile(db, agentPartial.id, ownerId, "bukti-termin-1.jpg", dateOffset(reportDate, -3));
  await db.agentPayment.create({
    data: {
      contractId: partialContract.id,
      amount: 8_000_000n,
      paidAt: dateOffset(reportDate, -3),
      note: "Termin 1 (40%)",
      proofStoredFileId: proofPartial.id,
      createdById: ownerId,
    },
  });
  await db.agentOwnerNote.create({
    data: {
      payeeId: agentPartial.id,
      ownerId,
      content: "Pelunasan sisa dijadwalkan setelah serah terima tahap 2.",
    },
  });

  // 3. Agent Lunas (2 cicilan)
  const agentPaid = await db.externalPayee.create({
    data: { type: PayeeType.AGENT, name: "Demo Klien - Agen Lunas", phone: "081200001003" },
  });
  const paidContract = await db.agentContract.create({
    data: { payeeId: agentPaid.id, contractAmount: 10_000_000n, createdById: ownerId },
  });
  const proofPaid1 = await createSeedProofFile(db, agentPaid.id, ownerId, "bukti-lunas-1.jpg", dateOffset(reportDate, -5));
  const proofPaid2 = await createSeedProofFile(db, agentPaid.id, ownerId, "bukti-lunas-2.jpg", dateOffset(reportDate, -1));
  await db.agentPayment.create({
    data: {
      contractId: paidContract.id,
      amount: 4_000_000n,
      paidAt: dateOffset(reportDate, -5),
      note: "DP awal",
      proofStoredFileId: proofPaid1.id,
      createdById: ownerId,
    },
  });
  await db.agentPayment.create({
    data: {
      contractId: paidContract.id,
      amount: 6_000_000n,
      paidAt: dateOffset(reportDate, -1),
      note: "Pelunasan",
      proofStoredFileId: proofPaid2.id,
      createdById: ownerId,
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
  if (!tableNames.includes("users") || !tableNames.includes("stored_files") || tableNames.length < 24) {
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
  process.stdout.write(`Reset seed selesai untuk tanggal ${reportDateString}: 6 akun, 3 proyek, 4 area, 1 freelance, 3 agent (Belum Dibayar/Cicilan/Lunas), 2 Comms.\n`);
  process.stdout.write(`File Drive lama dibersihkan: ${deletedFiles}.\n`);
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
