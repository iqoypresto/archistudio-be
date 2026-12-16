import type { Prisma } from "@prisma/client";
import { buildReportNumber } from "../../src/shared/reporting/report.helper.js";
import { seedAccounts } from "./seed-data.js";
import { mondayOf, seedDate, seedId } from "./seed-config.js";
import { createSeedFile, type SeedAssets } from "./seed-asset.js";

function workingDates(reference: string, start: number, count: number) {
  const dates: Date[] = [];
  for (let offset = start; dates.length < count; offset += 1) {
    const day = seedDate(reference, offset);
    if (day.getUTCDay() !== 0) dates.push(day);
  }
  return dates;
}
export function dailySeedSpecs(date: string) {
  const active = workingDates(date, -14, 3);
  const closed = workingDates(date, -20, 3);
  return [
    ...["bathroom", "finishing", "interior"].flatMap((area, areaIndex) => active.map((day, index) =>
      ({ area, day, supervisor: ["supervisor", "supervisor2", "supervisor3"][areaIndex]!, index,
        projectCode: area === "interior" ? "INT26" : "RK", archived: false }))),
    ...closed.map((day, index) => ({ area: "completed", day, supervisor: "supervisor", index,
      projectCode: "RUK26", archived: true })),
  ];
}
async function createDaily(tx: Prisma.TransactionClient, date: string, assets: SeedAssets) {
  for (const [position, spec] of dailySeedSpecs(date).entries()) {
    const day = spec.day.toISOString().slice(0, 10);
    const reportId = seedId(`daily:${spec.area}:${day}`);
    const user = seedAccounts.find(account => account.username === spec.supervisor)!;
    const noWork = spec.area === "interior" && spec.index === 1;
    const late = spec.index === 2;
    const submittedAt = new Date(`${day}T${late ? "18:10" : "16:30"}:00+07:00`);
    const asset = assets.daily[position]!;
    await createSeedFile(tx, asset, { purpose: "REPORT_PHOTO", targetType: "REPORT", targetId: reportId,
      uploadedById: seedId(`user:${spec.supervisor}`), uploadedAt: submittedAt });
    await tx.dailyReport.create({ data: { id: reportId, areaId: seedId(`area:${spec.area}`),
      reportNumber: buildReportNumber(spec.projectCode, spec.area === "finishing" ? "B" : "A", day),
      supervisorId: seedId(`user:${spec.supervisor}`), reportDate: spec.day, reportType: noWork ? "NO_WORK" : "WORK",
      progressText: noWork ? null : "Pemasangan dan pemeriksaan pekerjaan diselesaikan sesuai gambar kerja.",
      obstaclesText: noWork ? null : "Jalur material dibatasi selama bongkar muat.",
      tomorrowPlanText: noWork ? null : "Melanjutkan pekerjaan dan pemeriksaan mutu bersama Site Manager.",
      weather: noWork ? null : "CERAH", workerCount: noWork ? null : 8,
      noWorkReason: noWork ? "Hujan lebat; pekerjaan dihentikan untuk keselamatan." : null,
      submittedAt, isLate: late, signedByName: user.name, signedByTitle: user.jobTitle,
      archivedAt: spec.archived ? seedDate(date, -14) : null,
      photos: { create: { id: seedId(`daily-photo:${reportId}`), storedFileId: asset.id,
        caption: noWork ? "Kondisi lapangan saat pekerjaan dihentikan" : "Dokumentasi pekerjaan lapangan", sortOrder: 0 } } } });
  }
}
async function createManager(tx: Prisma.TransactionClient, date: string, assets: SeedAssets) {
  const week = mondayOf(seedDate(date, -7));
  const weekEnd = seedDate(week.toISOString().slice(0, 10), 6);
  const specs = [{ area: "bathroom", type: "WEEKLY" as const }, { area: "interior", type: "WEEKLY" as const },
    { area: "finishing", type: "URGENT" as const }];
  for (const [index, spec] of specs.entries()) {
    const reportId = seedId(`manager:${spec.area}:${spec.type}:${date}`);
    const asset = assets.manager[index]!;
    const submittedAt = spec.type === "URGENT" ? new Date(`${date}T10:00:00+07:00`)
      : new Date(`${seedDate(week.toISOString().slice(0, 10), 5).toISOString().slice(0, 10)}T17:30:00+07:00`);
    await createSeedFile(tx, asset, { purpose: "SITE_MANAGER_REPORT_PHOTO", targetType: "SITE_MANAGER_REPORT",
      targetId: reportId, targetQualifier: seedId(`area:${spec.area}`), uploadedById: seedId("user:site_manager"), uploadedAt: submittedAt });
    await tx.siteManagerReport.create({ data: { id: reportId, areaId: seedId(`area:${spec.area}`),
      authorId: seedId("user:site_manager"), type: spec.type,
      routineWeekStart: spec.type === "WEEKLY" ? week : null,
      routineWeekEnd: spec.type === "WEEKLY" ? weekEnd : null,
      eventDate: spec.type === "URGENT" ? seedDate(date) : null, submittedAt,
      bodyBlocks: [{ type: "paragraph", text: spec.type === "WEEKLY"
        ? "Pekerjaan berjalan sesuai urutan. Pemeriksaan mutu dan koordinasi material telah dilakukan bersama Supervisor."
        : "Ditemukan rembesan pada sambungan pipa. Jalur sudah diamankan dan tim melakukan pemeriksaan." }],
      photos: { create: { id: seedId(`manager-photo:${reportId}`), storedFileId: asset.id,
        caption: "Kondisi pekerjaan saat pemeriksaan lapangan", position: 0 } } } });
  }
}
export async function createSeedReports(tx: Prisma.TransactionClient, date: string, assets: SeedAssets) {
  await createDaily(tx, date, assets);
  await createManager(tx, date, assets);
}
