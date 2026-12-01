import type { Prisma } from "@prisma/client";
import { parseDateOnlyUtc, toBusinessDateString } from "../../helpers/date.helper.js";
import { ReportArchiveRepository } from "./report-archive.repository.js";

export class ReportArchiveService {
  /** Mengarsipkan laporan eligible pada scope yang sudah diotorisasi, tanpa cron (BR-25). */
  static async process(
    scope: Prisma.DailyReportWhereInput,
    now = new Date(),
    knownTimezone?: string,
  ): Promise<boolean | void> {
    if (knownTimezone) {
      const today = parseDateOnlyUtc(toBusinessDateString(now, knownTimezone));
      const updated = await ReportArchiveRepository.archiveBefore(scope, knownTimezone, today, now);
      return updated.count > 0;
    }
    const timezones = await ReportArchiveRepository.findTimezones(scope);
    if (timezones.length === 0) return false;
    const results = await Promise.all(
      timezones.map((timezone) => {
        const today = parseDateOnlyUtc(toBusinessDateString(now, timezone));
        return ReportArchiveRepository.archiveBefore(scope, timezone, today, now);
      }),
    );
    return results.some((result) => result.count > 0);
  }
}
