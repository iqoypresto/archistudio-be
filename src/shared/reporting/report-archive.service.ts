import type { Prisma } from "@prisma/client";
import { parseDateOnlyUtc, toBusinessDateString } from "../../core/time/business-date.js";
import { ReportArchiveRepository } from "./report-archive.repository.js";

export class ReportArchiveService {
  /** Mengarsipkan laporan eligible pada scope yang sudah diotorisasi, tanpa cron (BR-25). */
  static async process(scope: Prisma.DailyReportWhereInput, now = new Date()): Promise<void> {
    const today = parseDateOnlyUtc(toBusinessDateString(now));
    await ReportArchiveRepository.archiveBefore(scope, today, now);
  }
}
