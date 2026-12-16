import { describe, expect, it, vi } from "vitest";
import type { Prisma } from "@prisma/client";
import { seedAccounts, seedProjects } from "../prisma/seed/seed-data.js";
import { createSeedReports, dailySeedSpecs } from "../prisma/seed/seed-report.repository.js";
import { databaseFingerprint, mondayOf, seedConfig, seedId, type SeedAsset } from "../prisma/seed/seed-config.js";
import { chooseSeedAssets } from "../prisma/seed/seed-asset.js";

function assets(purpose: SeedAsset["purpose"], count: number): SeedAsset[] {
  return Array.from({ length: count }, (_, index) => ({ id: seedId(`${purpose}:${index}`),
    driveFileId: `${purpose}-${index}`, driveFolderId: "folder", purpose,
    fileName: `${index}.jpg`, mimeType: "image/jpeg", sizeBytes: 100 }));
}
describe("Dataset baru memakai akun role dan riwayat yang konsisten", () => {
  it("username unik memakai role; nama yang sudah dipakai pengguna dipertahankan", () => {
    expect(seedAccounts.map(account => account.username)).toEqual([
      "owner", "admin", "site_manager", "supervisor", "supervisor2", "supervisor3", "supervisor4",
    ]);
    expect(seedAccounts.find(account => account.username === "site_manager")?.name).toBe("Dayat");
    expect(seedProjects("2026-12-13").find(project => project.code === "RK")?.name).toBe("Project Renovasi Kantor");
    expect(seedConfig([]).apply).toBe(false);
  });
  it.each(["2026-12-13", "2026-12-14", "2026-12-19", "2027-01-01"])("tanggal %s tidak membuat laporan Minggu/future atau overlap proyek lama", date => {
    const projects = seedProjects(date);
    const ended = projects.find(project => project.code === "RUK26")!;
    const active = projects.find(project => project.code === "RK")!;
    expect(ended.endDate!.getTime()).toBeLessThan(active.startDate.getTime());
    const specs = dailySeedSpecs(date);
    expect(specs).toHaveLength(12);
    for (const spec of specs) {
      expect(spec.day.getUTCDay()).not.toBe(0);
      expect(spec.day <= new Date(`${date}T00:00:00Z`)).toBe(true);
      const project = projects.find(project => project.code === spec.projectCode)!;
      expect(spec.day >= project.startDate).toBe(true);
      if (project.endDate) expect(spec.day <= project.endDate).toBe(true);
    }
    expect(mondayOf(new Date(`${date}T00:00:00Z`)).getUTCDay()).toBe(1);
  });
  it("identitas stabil dan fingerprint membedakan tenant pada pooler yang sama", () => {
    expect(seedId("user:owner")).toBe(seedId("user:owner"));
    expect(seedId("user:owner")).not.toBe(seedId("user:admin"));
    expect(databaseFingerprint("postgresql://tenant-a:secret@pooler/db"))
      .not.toBe(databaseFingerprint("postgresql://tenant-b:secret@pooler/db"));
  });
  it("menolak kekurangan dan duplikasi file nyata sebelum reset", () => {
    const source = [...assets("REPORT_PHOTO", 18), ...assets("SITE_MANAGER_REPORT_PHOTO", 1),
      ...assets("EXPENSE_PROOF", 4), ...assets("PAYMENT_PROOF", 2)];
    const selected = Object.values(chooseSeedAssets(source)).flat();
    expect(selected).toHaveLength(21);
    expect(new Set(selected.map(file => file.driveFileId)).size).toBe(21);
    expect(() => chooseSeedAssets(source.filter(file => file.purpose !== "PAYMENT_PROOF"))).toThrow("payment");
    const duplicate = source.map(file => ({ ...file, driveFileId: "same-file" }));
    expect(() => chooseSeedAssets(duplicate)).toThrow("duplikat");
  });
  it("generator memakai format nomor aplikasi dan membuat laporan lengkap tanpa lokasi", async () => {
    const rows: Record<string, unknown>[] = [];
    const source = [...assets("REPORT_PHOTO", 18), ...assets("SITE_MANAGER_REPORT_PHOTO", 1),
      ...assets("EXPENSE_PROOF", 4), ...assets("PAYMENT_PROOF", 2)];
    const smRows: Record<string, unknown>[] = [];
    const tx = { storedFile: { create: vi.fn() },
      siteManagerReport: { create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { smRows.push(data); return data; }) },
      dailyReport: { create: vi.fn(async ({ data }: { data: Record<string, unknown> }) => { rows.push(data); return data; }) } };
    await createSeedReports(tx as unknown as Prisma.TransactionClient, "2026-12-13", chooseSeedAssets(source));
    expect(rows).toHaveLength(12);
    for (const row of rows) {
      expect(row.reportNumber).toMatch(/^LH\/(RK|INT26|RUK26)\/[AB]\/\d{8}$/);
      expect(row).not.toHaveProperty("locationText");
      expect(row.signedByName).toBeTruthy();
      expect(row.photos).toBeTruthy();
    }
    expect(tx.siteManagerReport.create).toHaveBeenCalledTimes(3);
    expect(smRows.filter(row => row.type === "WEEKLY").every(row =>
      row.routineWeekStart instanceof Date && row.routineWeekEnd instanceof Date
      && (row.routineWeekEnd as Date).getTime() - (row.routineWeekStart as Date).getTime() === 6 * 86_400_000)).toBe(true);
    expect(smRows.filter(row => row.type === "URGENT").every(row =>
      row.routineWeekStart === null && row.routineWeekEnd === null)).toBe(true);
  });
});
