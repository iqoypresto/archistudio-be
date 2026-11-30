import "dotenv/config";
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

const DEMO_DATE = new Date("2026-12-01T00:00:00.000Z");
const OLD_DATE = new Date("2026-11-20T00:00:00.000Z");

const accounts = [
  { username: "client_owner", name: "Demo Klien - Owner", phone: "081199900001", role: Role.OWNER, jobTitle: "Owner" },
  { username: "client_admin", name: "Demo Klien - Admin", phone: "081199900002", role: Role.ADMIN, jobTitle: "Admin Proyek" },
  { username: "client_manager", name: "Demo Klien - Site Manager", phone: "081199900003", role: Role.SITE_MANAGER, jobTitle: "Site Manager" },
  { username: "client_supervisor", name: "Demo Klien - Supervisor A", phone: "081199900004", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
  { username: "client_supervisor2", name: "Demo Klien - Supervisor B", phone: "081199900005", role: Role.SUPERVISOR, jobTitle: "Supervisor" },
] as const;

function requireDemoPassword(rotatePassword: boolean): string {
  if (!["development", "test"].includes(process.env.NODE_ENV ?? "development")) {
    throw new Error("Seed demo klien hanya boleh berjalan pada NODE_ENV development atau test.");
  }
  if (rotatePassword && !process.env.CLIENT_DEMO_PASSWORD) {
    throw new Error("Rotasi password membutuhkan CLIENT_DEMO_PASSWORD di .env.");
  }
  const password = process.env.CLIENT_DEMO_PASSWORD || process.env.SEED_DEFAULT_PASSWORD;
  if (!password || password.length < 8 || password.length > 100) {
    throw new Error("Set CLIENT_DEMO_PASSWORD atau SEED_DEFAULT_PASSWORD sepanjang 8–100 karakter.");
  }
  return password;
}

async function ensureAccounts(password: string, rotatePassword: boolean) {
  const passwordHash = await bcrypt.hash(password, 10);
  const users = new Map<string, string>();
  const existingAccounts = await prisma.user.findMany({
    where: { username: { in: accounts.map((account) => account.username) } },
  });
  const existingByUsername = new Map(existingAccounts.map((user) => [user.username, user]));
  for (const account of accounts) {
    const existing = existingByUsername.get(account.username);
    if (existing && (existing.role !== account.role || !existing.isActive || existing.deletedAt)) {
      throw new Error(`Akun ${account.username} sudah ada dengan role atau status berbeda.`);
    }
  }

  for (const account of accounts) {
    const existing = existingByUsername.get(account.username);
    if (existing) {
      const passwordMatches = await bcrypt.compare(password, existing.passwordHash);
      if (!passwordMatches && !rotatePassword) {
        throw new Error(`Password ${account.username} berbeda. Jalankan prisma:seed:client:rotate-password untuk menggantinya.`);
      }
      if (!passwordMatches) {
        await prisma.$transaction(async (tx) => {
          await tx.user.update({ where: { id: existing.id }, data: { passwordHash } });
          await tx.refreshToken.updateMany({
            where: { userId: existing.id, revokedAt: null },
            data: { revokedAt: new Date() },
          });
        });
      }
      users.set(account.username, existing.id);
      continue;
    }
    const created = await prisma.user.create({ data: { ...account, passwordHash } });
    users.set(account.username, created.id);
  }
  return users;
}

function idOf(users: Map<string, string>, username: string): string {
  const id = users.get(username);
  if (!id) throw new Error(`Akun demo ${username} tidak ditemukan.`);
  return id;
}

async function ensureArea(projectId: string, code: string, name: string, supervisorId: string, ownerId: string, startDate: Date) {
  const area = await prisma.area.upsert({
    where: { projectId_code: { projectId, code } },
    update: {},
    create: { projectId, code, name },
  });
  const active = await prisma.areaAssignment.findFirst({ where: { areaId: area.id, endDate: null } });
  if (active) {
    if (active.supervisorId !== supervisorId || active.startDate.getTime() !== startDate.getTime()) {
      throw new Error(`Penugasan area ${code} pada proyek ${projectId} berbeda dari fixture demo.`);
    }
  } else {
    await prisma.areaAssignment.create({ data: { areaId: area.id, supervisorId, assignedById: ownerId, startDate } });
  }
}

async function ensureProjects(users: Map<string, string>) {
  const ownerId = idOf(users, "client_owner");
  const managerId = idOf(users, "client_manager");
  const active = await prisma.project.upsert({
    where: { code: "CLIENT26" },
    update: {},
    create: {
      code: "CLIENT26", name: "Demo Klien - Renovasi Kantor", location: "Jakarta Selatan",
      clientName: "Klien Demo", startDate: DEMO_DATE, status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta", routineHolidays: [0], siteManagerId: managerId,
    },
  });
  if (active.status !== ProjectStatus.BERJALAN || active.siteManagerId !== managerId) {
    throw new Error("Proyek CLIENT26 sudah berubah; seed tidak akan menimpanya.");
  }
  await ensureArea(active.id, "A", "Area Struktur", idOf(users, "client_supervisor"), ownerId, DEMO_DATE);
  await ensureArea(active.id, "B", "Area Interior", managerId, ownerId, DEMO_DATE);
  await ensureArea(active.id, "C", "Area Finishing", idOf(users, "client_supervisor2"), ownerId, DEMO_DATE);

  const overdue = await prisma.project.upsert({
    where: { code: "CLIENT26-LATE" },
    update: {},
    create: {
      code: "CLIENT26-LATE", name: "Demo Klien - Proyek Tertunggak", location: "Jakarta Barat",
      clientName: "Klien Demo", startDate: OLD_DATE, status: ProjectStatus.BERJALAN,
      timezone: "Asia/Jakarta", routineHolidays: [0], siteManagerId: managerId,
    },
  });
  if (overdue.status !== ProjectStatus.BERJALAN) throw new Error("Proyek CLIENT26-LATE sudah berubah.");
  await ensureArea(overdue.id, "A", "Area Tertunggak", idOf(users, "client_supervisor2"), ownerId, OLD_DATE);

  const archived = await prisma.project.upsert({
    where: { code: "CLIENT26-ARSIP" },
    update: {},
    create: {
      code: "CLIENT26-ARSIP", name: "Demo Klien - Proyek Selesai", location: "Jakarta Pusat",
      clientName: "Klien Demo", startDate: new Date("2026-10-01T00:00:00.000Z"),
      endDate: OLD_DATE, status: ProjectStatus.SELESAI,
      completedAt: new Date("2026-11-28T00:00:00.000Z"), timezone: "Asia/Jakarta", routineHolidays: [0],
    },
  });
  if (archived.status !== ProjectStatus.SELESAI) throw new Error("Proyek CLIENT26-ARSIP sudah berubah.");
  const archivedArea = await prisma.area.upsert({
    where: { projectId_code: { projectId: archived.id, code: "A" } },
    update: {},
    create: { projectId: archived.id, code: "A", name: "Area Selesai" },
  });
  const oldAssignment = await prisma.areaAssignment.findFirst({ where: { areaId: archivedArea.id } });
  if (!oldAssignment) {
    await prisma.areaAssignment.create({
      data: {
        areaId: archivedArea.id, supervisorId: idOf(users, "client_supervisor"), assignedById: ownerId,
        startDate: new Date("2026-10-01T00:00:00.000Z"), endDate: OLD_DATE,
      },
    });
  }
  return active.id;
}

async function ensurePaymentExamples(ownerId: string) {
  const people = [
    { id: "00000000-0000-4000-8000-000000000101", type: PayeeType.FREELANCE, name: "Demo Klien - Teknisi Freelance" },
    { id: "00000000-0000-4000-8000-000000000102", type: PayeeType.AGENT, name: "Demo Klien - Agen Material" },
  ];
  for (const person of people) {
    await prisma.externalPayee.upsert({ where: { id: person.id }, update: {}, create: person });
  }
  const records = [
    { id: "00000000-0000-4000-8000-000000000201", payeeId: people[0]!.id, status: PaymentStatus.UNPAID, amount: new Prisma.Decimal("1250000.00"), recordDate: OLD_DATE, dueDate: new Date("2026-11-27T00:00:00.000Z") },
    { id: "00000000-0000-4000-8000-000000000202", payeeId: people[1]!.id, status: PaymentStatus.PAID, amount: new Prisma.Decimal("2750000.00"), recordDate: new Date("2026-11-29T00:00:00.000Z"), dueDate: null },
  ];
  for (const record of records) {
    await prisma.paymentRecord.upsert({ where: { id: record.id }, update: {}, create: { ...record, createdById: ownerId } });
  }
}

async function ensureCommsExamples(projectId: string, ownerId: string, adminId: string) {
  const entries = [
    { id: "00000000-0000-4000-8000-000000000301", direction: CommsDirection.INBOUND, subject: "Permintaan jadwal pekerjaan", note: "Contoh pesan masuk untuk uji daftar dan pencarian.", createdById: ownerId },
    { id: "00000000-0000-4000-8000-000000000302", direction: CommsDirection.OUTBOUND, subject: "Konfirmasi jadwal pekerjaan", note: "Contoh pesan keluar untuk uji penyuntingan.", createdById: adminId },
  ];
  for (const entry of entries) {
    await prisma.commsEntry.upsert({
      where: { id: entry.id }, update: {},
      create: { ...entry, projectId, entryDate: DEMO_DATE },
    });
  }
}

async function main() {
  const rotatePassword = process.argv.includes("--rotate-password");
  const password = requireDemoPassword(rotatePassword);
  const users = await ensureAccounts(password, rotatePassword);
  const projectId = await ensureProjects(users);
  await ensurePaymentExamples(idOf(users, "client_owner"));
  await ensureCommsExamples(projectId, idOf(users, "client_owner"), idOf(users, "client_admin"));
  process.stdout.write(`Seed demo siap: ${accounts.length} akun, 3 proyek, 5 area, 2 penerima pembayaran, 2 pembayaran, 2 Comms.\n`);
  process.stdout.write(`Akun: ${accounts.map((account) => account.username).join(", ")}\n`);
  process.stdout.write("Password diambil dari CLIENT_DEMO_PASSWORD atau SEED_DEFAULT_PASSWORD; tidak dicetak.\n");
  if (rotatePassword) process.stdout.write("Password akun demo telah diselaraskan; sesi lama dengan password berbeda dicabut.\n");
}

main().catch((error: unknown) => {
  process.stderr.write(`Seed demo gagal: ${String(error)}\n`);
  process.exitCode = 1;
}).finally(async () => {
  await prisma.$disconnect();
});
