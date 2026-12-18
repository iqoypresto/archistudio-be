import { DriveStorageCleanupService } from "../../../../shared/uploads/drive-storage-cleanup.service.js";
import { UploadCleanerRepository } from "../../../../shared/uploads/upload-cleaner.repository.js";
import { z } from "zod";
import type { AuthenticatedUser } from "../../../../core/security/express.js";
import { ResponseError } from "../../../../core/errors/response-error.util.js";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
import { formatPeriodRange, formatSingleDate } from "../../../../shared/site-manager-reports/site-manager-report-display.helper.js";
import { SiteManagerWriteRepository } from "../../../../shared/site-manager-reports/site-manager-write.repository.js";
import { SiteManagerSessionRepository } from "../../../../shared/site-manager-reports/site-manager-session.repository.js";
import { managerContextSchema, managerSessionSchema } from "./site-manager-context.validation.js";

const SITE_MANAGER_CANCEL_MAX_FILES = 20;
const SITE_MANAGER_CANCEL_TIMEOUT_MS = 8_000;

function context(user: AuthenticatedUser, body: z.infer<typeof managerContextSchema>) {
  if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN");
  return { authorId: user.id, areaId: body.areaId, type: body.type,
    weekStart: body.weekStart ? parseDateOnlyUtc(body.weekStart) : null,
    eventDate: body.eventDate ? parseDateOnlyUtc(body.eventDate) : null };
}
function contextPeriod(type: "WEEKLY" | "URGENT", weekStart?: string, eventDate?: string) {
  const weekEnd = type === "WEEKLY" && weekStart ? addDaysToDateString(weekStart, 6) : undefined;
  const periodLabel = type === "WEEKLY" && weekStart && weekEnd
    ? `Minggu ${formatPeriodRange(weekStart, weekEnd)}`
    : type === "URGENT" && eventDate ? `Tanggal kejadian ${formatSingleDate(eventDate)}` : null;
  return { weekEnd, periodLabel };
}
export class ManagerContextService {
  static async form(user: AuthenticatedUser, body: z.infer<typeof managerContextSchema>) {
    const area = await SiteManagerWriteRepository.context(context(user, body));
    const report = body.type === "WEEKLY" && body.weekStart ? await SiteManagerWriteRepository.existingWeekly(body.areaId, parseDateOnlyUtc(body.weekStart)) : null;
    const { weekEnd, periodLabel } = contextPeriod(body.type, body.weekStart, body.eventDate);
    return { ...body, weekEnd, periodLabel, area, businessDate: toBusinessDateString(new Date()), canCreate: !report,
      reportId: report?.id ?? null, blockedReason: report ? "Laporan rutin periode ini sudah terkirim." : null };
  }
  static async initialize(user: AuthenticatedUser, body: z.infer<typeof managerSessionSchema>) {
    const session = await SiteManagerSessionRepository.initialize(body.reportId, context(user, body));
    const { weekEnd, periodLabel } = contextPeriod(body.type, body.weekStart, body.eventDate);
    return { sessionId: session.id, reportId: session.reportId, expiresAt: session.expiresAt,
      status: session.status, context: { area: session.area, type: session.type, weekStart: body.weekStart, weekEnd, periodLabel, eventDate: body.eventDate } };
  }
  static async status(user: AuthenticatedUser, id: string) {
    if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN");
    const session = await SiteManagerSessionRepository.owned(id, user.id);
    if (!session) throw new ResponseError("RESOURCE_NOT_FOUND");
    const status = session.status === "OPEN" && session.expiresAt <= new Date() ? "EXPIRED" : session.status;
    return { sessionId: id, status, reportId: session.submittedReportId, expiresAt: session.expiresAt, files: status === "OPEN" ? await SiteManagerSessionRepository.files(session.reportId, user.id) : [] };
  }
  static async cancel(user: AuthenticatedUser, id: string) {
    if (user.role !== "SITE_MANAGER") throw new ResponseError("FORBIDDEN");
    await SiteManagerSessionRepository.cancel(id, user.id);
    const cleanup = await DriveStorageCleanupService.cleanupExpiredAndPending(undefined, id, {
      maxFiles: SITE_MANAGER_CANCEL_MAX_FILES,
      timeoutMs: SITE_MANAGER_CANCEL_TIMEOUT_MS,
    });
    const cleanupPending = await UploadCleanerRepository.hasPendingForManagerReport(id);
    return { status: "CANCELLED", cancelled: true, photosDeleted: cleanup.filesDeleted, cleanupPending };
  }
}
