import type { Prisma } from "@prisma/client";
import { parseDateOnlyUtc, toBusinessDateString } from "../../helpers/date.helper.js";
import { ReportArchiveRepository } from "./report-archive.repository.js";

export class ReportArchiveService {
  /** Mengarsipkan laporan eligible pada scope yang sudah diotorisasi secara paralel, tanpa cron (BR-25). */
  static async process(scope: Prisma.DailyReportWhereInput, now = new Date()): Promise<void> {
    const timezones = await ReportArchiveRepository.findTimezones(scope);
    if (timezones.length === 0) return;
    await Promise.all(
      timezones.map((timezone) => {
        const today = parseDateOnlyUtc(toBusinessDateString(now, timezone));
        return ReportArchiveRepository.archiveBefore(scope, timezone, today, now);
      }),
    );
  }
}
