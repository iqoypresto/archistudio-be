import { SiteManagerSessionRepository } from "../site-manager-reports/site-manager-session.repository.js";
import { Role, StoredFileStatus } from "@prisma/client";
import { toIsoDateOnly } from "../reporting/report.helper.js";
import type { Readable } from "node:stream";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { isCommsAllowedRole } from "../guards/role-policy.js";
import { parseDateOnlyUtc, toBusinessDateString, addDaysToDateString } from "../../core/time/business-date.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { streamDriveFile, streamDriveThumbnail } from "../../core/storage/drive-file.adapter.js";
import { ProjectReadService as ProjectService } from "../projects/project-read.service.js";
import { FileRepository } from "./file.repository.js";

export type FileContentVariant = "full" | "thumb";

export interface OpenContentOptions {
  variant?: FileContentVariant;
  ifNoneMatch?: string;
}

export type AuthorizedFileContent =
  | { notModified: true; etag: string }
  | {
      notModified: false;
      etag: string;
      stream: Readable;
      fileName: string;
      mimeType: string;
      sizeBytes: number | null;
    };

function matchesIfNoneMatch(headerValue: string | undefined, etag: string): boolean {
  if (!headerValue) return false;
  return headerValue
    .split(",")
    .map((part) => part.trim().replace(/^W\//, ""))
    .some((candidate) => candidate === "*" || candidate === etag);
}

function resolveRequestedVariant(mimeType: string, requested?: FileContentVariant): FileContentVariant {
  return requested === "thumb" && mimeType.startsWith("image/") ? "thumb" : "full";
}

export class FileService {
  /** Internal callers receive storage metadata only after the same checks as file delivery. */
  static async authorizedMetadata(id: string, user: AuthenticatedUser) {
    const file = await FileRepository.findById(id);
    if (!file || file.status !== StoredFileStatus.READY || !file.driveFileId) throw new ResponseError("RESOURCE_NOT_FOUND");
    await FileService.assertCanRead(file, user);
    return { id: file.id, driveFileId: file.driveFileId, fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes };
  }
  static async openContent(
    id: string,
    user: AuthenticatedUser,
    options?: OpenContentOptions,
  ): Promise<AuthorizedFileContent> {
    const file = await FileService.authorizedMetadata(id, user);
    const variant = resolveRequestedVariant(file.mimeType, options?.variant);
    const expectedEtag = `"${file.id}-${variant}"`;
    if (matchesIfNoneMatch(options?.ifNoneMatch, expectedEtag)) {
      return { notModified: true, etag: expectedEtag };
    }
    return FileService.loadStream(
      { id: file.id, driveFileId: file.driveFileId, fileName: file.fileName, mimeType: file.mimeType, sizeBytes: file.sizeBytes },
      variant,
      expectedEtag,
    );
  }

  private static async loadStream(
    file: { id: string; driveFileId: string; fileName: string; mimeType: string; sizeBytes: number },
    variant: FileContentVariant,
    expectedEtag: string,
  ): Promise<Extract<AuthorizedFileContent, { notModified: false }>> {
    if (variant === "thumb") {
      const thumb = await streamDriveThumbnail(file.driveFileId);
      if (thumb) {
        return {
          notModified: false,
          etag: expectedEtag,
          stream: thumb.body,
          fileName: file.fileName,
          mimeType: thumb.mimeType,
          sizeBytes: thumb.sizeBytes,
        };
      }
    }
    const content = await streamDriveFile(file.driveFileId);
    return {
      notModified: false,
      etag: `"${file.id}-full"`,
      stream: content.body,
      fileName: file.fileName,
      mimeType: file.mimeType,
      sizeBytes: file.sizeBytes,
    };
  }

  private static async assertCanRead(
    file: NonNullable<Awaited<ReturnType<typeof FileRepository.findById>>>,
    user: AuthenticatedUser,
  ): Promise<void> {
    const area = file.reportPhoto?.report.area ?? file.siteManagerReportPhoto?.report.area ?? file.expensePhoto?.expense.area ?? file.expenseProof?.area;
    if (user.role === Role.SITE_MANAGER && area && (area.deletedAt || area.project?.deletedAt)) throw new ResponseError("RESOURCE_NOT_FOUND");
    if (file.reportPhoto) {
      return FileService.assertReportRead(file.reportPhoto.report, user);
    }
    if (file.paymentRecord || file.agentPayment || file.projectDocument) {
      return FileService.assertOwner(user.role);
    }
    if (file.drawing) {
      if (user.role !== Role.OWNER && (await FileRepository.isDrawingArchived(file.drawing.id))) {
        throw new ResponseError("FORBIDDEN", "Hanya Owner yang dapat mengakses Drawing yang sudah diarsipkan.");
      }
      await ProjectService.assertCanAccessProject(user, file.drawing.projectId);
      return;
    }
    if (file.commsEntry) {
      if (!isCommsAllowedRole(user.role)) throw new ResponseError("FORBIDDEN");
      await ProjectService.assertCanAccessProject(user, file.commsEntry.projectId);
      return;
    }
    if (file.siteManagerReportPhoto) {
      return FileService.assertSiteManagerReportRead(file.siteManagerReportPhoto.report, user);
    }
    if (file.expensePhoto) return FileService.assertExpenseRead(file.expensePhoto.expense, user);
    if (file.expenseProof) {
      return FileService.assertExpenseRead(file.expenseProof, user);
    }
    if (user.role === Role.SITE_MANAGER && file.purpose === "SITE_MANAGER_REPORT_PHOTO" && file.targetType === "SITE_MANAGER_REPORT" &&
      file.uploadedById === user.id && file.targetQualifier) {
      await SiteManagerSessionRepository.assertUpload(file.targetId, user.id, file.targetQualifier);
      return;
    }
    throw new ResponseError("RESOURCE_NOT_FOUND");
  }

  private static assertSiteManagerReportRead(report: {
    authorId: string; routineWeekStart: Date | null; routineWeekEnd?: Date | null; eventDate?: Date | null; submittedAt: Date;
    area: { siteManagerAssignments: { siteManagerId: string; startDate: Date; endDate: Date | null }[] };
  }, user: AuthenticatedUser): void {
    if (user.role === Role.OWNER || user.role === Role.ADMIN) return;
    if (user.role !== Role.SITE_MANAGER) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const reportDate = report.routineWeekEnd
      ? addDaysToDateString(toIsoDateOnly(report.routineWeekEnd), -1)
      : report.routineWeekStart
        ? addDaysToDateString(toIsoDateOnly(report.routineWeekStart), 5)
        : report.eventDate
          ? toIsoDateOnly(report.eventDate)
          : toBusinessDateString(report.submittedAt);
    const assigned = report.area.siteManagerAssignments.some((item) => item.siteManagerId === user.id &&
      reportDate >= toIsoDateOnly(item.startDate) && (!item.endDate || reportDate <= toIsoDateOnly(item.endDate)));
    if (!assigned) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  }

  private static assertExpenseRead(expense: {
    supervisorId: string; expenseDate: Date;
    area: { siteManagerAssignments: { siteManagerId: string; startDate: Date; endDate: Date | null }[] };
  }, user: AuthenticatedUser): void {
    if (user.role === Role.OWNER || user.role === Role.ADMIN ||
      (user.role === Role.SUPERVISOR && expense.supervisorId === user.id)) return;
    const date = toIsoDateOnly(expense.expenseDate);
    const assigned = user.role === Role.SITE_MANAGER && expense.area.siteManagerAssignments.some((item) =>
      item.siteManagerId === user.id && date >= toIsoDateOnly(item.startDate) &&
      (!item.endDate || date <= toIsoDateOnly(item.endDate)));
    if (!assigned) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  }

  private static assertReportRead(
    report: {
      supervisorId: string;
      reportDate: Date;
      area: {
        assignments: { supervisorId: string; startDate: Date; endDate: Date | null }[];
        siteManagerAssignments: { siteManagerId: string; startDate: Date; endDate: Date | null }[];
      };
    },
    user: AuthenticatedUser,
  ): void {
    if (user.role === Role.OWNER || user.role === Role.ADMIN) return;
    if (user.role === Role.SITE_MANAGER) {
      const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
      if (!report.area.siteManagerAssignments.some((item) => item.siteManagerId === user.id &&
        item.startDate <= today && (!item.endDate || item.endDate >= today))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
      return;
    }
    if (user.role === Role.SUPERVISOR && report.supervisorId !== user.id) {
      throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    }
    const reportDate = toIsoDateOnly(report.reportDate);
    const history = report.area.assignments;
    const allowed = history.some((item) => {
      const assigneeId = "siteManagerId" in item ? item.siteManagerId : item.supervisorId;
      if (assigneeId !== user.id) return false;
      const startDate = toIsoDateOnly(item.startDate);
      const endDate = item.endDate ? toIsoDateOnly(item.endDate) : null;
      return reportDate >= startDate && (!endDate || reportDate <= endDate);
    });
    if (!allowed) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  }

  private static assertOwner(role: Role): void {
    if (role !== Role.OWNER) throw new ResponseError("FORBIDDEN");
  }
}
