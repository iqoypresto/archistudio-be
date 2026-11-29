import type { Request, Response } from "express";
import { COMMON_MESSAGES } from "../../constants/message.constant.js";
import { ResponseHelper } from "../../helpers/response.helper.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { validate } from "../../validations/validate.js";
import { ReportLockService } from "./report-lock.service.js";
import { ReportService } from "./report.service.js";
import { ReportDirectService } from "./report-direct.service.js";
import { ReportReadService } from "./report-read.service.js";
import { ReportUploadSessionService } from "./report-upload-session.service.js";
import { DriveStorageCleanupService } from "../upload/drive-storage-cleanup.service.js";
import { createReportUploadSessionSchema, reportUploadSessionParamsSchema } from "./report-upload-session.validation.js";
import { ReportUnlockService } from "./report-unlock.service.js";
import {
  unlockAreaBodySchema,
  unlockAreaParamsSchema,
} from "./report-unlock.validation.js";
import { ReportValidation } from "./report.validation.js";

export class ReportController {
  /** Arsip harian Owner/Admin (US-26, BR-25). */
  static async listArchive(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const query = validate(ReportValidation.QUERY.archive, req.query);
    const { items, meta, tabCounts } = await ReportReadService.list(query, req.user, true);
    ResponseHelper.paginated(res, COMMON_MESSAGES.FETCHED, items, meta, tabCounts ? { tabCounts } : undefined);
  }

  /** Mengembalikan status tugas harian & kunci bertahap area milik supervisor (US-07, US-10). */
  static async getMyAreasStatus(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const result = await ReportLockService.getMyAreasStatus(req.user.id);
    ResponseHelper.ok(res, COMMON_MESSAGES.FETCHED, result);
  }

  /** Mengambil daftar kewajiban dan laporan terlambat dengan filter serta paginasi server-side. */
  static async listMyReportWorkItems(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const query = validate(ReportValidation.QUERY.myObligations, req.query);
    const { items, meta } = await ReportLockService.listMyReportWorkItems(req.user.id, query);
    ResponseHelper.paginated(res, COMMON_MESSAGES.FETCHED, items, meta);
  }

  /** Mengembalikan daftar laporan harian berpaginasi sesuai cakupan role (US-12, US-13). */
  static async listReports(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const query = validate(ReportValidation.QUERY.list, req.query);
    const { items, meta, tabCounts } = await ReportService.listReports(query, req.user);
    ResponseHelper.paginated(res, COMMON_MESSAGES.FETCHED, items, meta, tabCounts ? { tabCounts } : undefined);
  }

  /** Mengembalikan detail laporan harian beserta foto dan riwayat revisi (US-13). */
  static async getReportById(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { id } = validate(ReportValidation.PARAMS.id, req.params);
    const result = await ReportService.getReportById(id, req.user);
    ResponseHelper.ok(res, COMMON_MESSAGES.FETCHED, result);
  }

  /** Membuat laporan langsung terkirim setelah foto diunggah oleh Supervisor. */
  static async submitNew(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const body = validate(ReportValidation.BODY.submitNew, req.body);
    const result = await ReportDirectService.submit(body, req.user);
    ResponseHelper.created(res, "Laporan harian berhasil dikirim.", result);
  }

  static async createUploadSession(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const body = validate(createReportUploadSessionSchema, req.body);
    const result = await ReportUploadSessionService.create(body, req.user);
    ResponseHelper.created(res, COMMON_MESSAGES.CREATED, { sessionId: result.id, expiresAt: result.expiresAt.toISOString() });
  }

  static async cancelUploadSession(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { sessionId } = validate(reportUploadSessionParamsSchema, req.params);
    const result = await ReportUploadSessionService.cancel(sessionId, req.user);
    ResponseHelper.ok(res, COMMON_MESSAGES.UPDATED, result);
  }

  static async cleanupUploadSessions(_req: Request, res: Response): Promise<void> {
    const [reportResult, driveResult] = await Promise.all([
      ReportUploadSessionService.cleanupExpired(),
      DriveStorageCleanupService.cleanupExpiredAndPending(),
    ]);
    const result = {
      sessions: reportResult.sessions,
      photosDeleted: reportResult.photosDeleted,
      filesDeleted: driveResult.filesDeleted,
      failures: reportResult.failures + driveResult.failures,
    };
    ResponseHelper.ok(res, COMMON_MESSAGES.UPDATED, result);
  }

  /** Merevisi isi laporan terkirim khusus OWNER + mencatat riwayat snapshot (US-14, BR-24). */
  static async reviseReport(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { id } = validate(ReportValidation.PARAMS.id, req.params);
    const body = validate(ReportValidation.BODY.revise, req.body);
    const result = await ReportService.reviseReport(id, body, req.user);
    ResponseHelper.ok(res, "Laporan harian berhasil direvisi oleh Owner.", result);
  }

  /** Membuka kunci manual untuk area yang tertunggak > 3 hari kerja (US-11, BR-22). */
  static async unlockArea(req: Request, res: Response): Promise<void> {
    if (!req.user) throw new ResponseError("AUTHENTICATION_REQUIRED");
    const { areaId } = validate(unlockAreaParamsSchema, req.params);
    const body = validate(unlockAreaBodySchema, req.body);
    const result = await ReportUnlockService.unlockArea(areaId, req.user.id, body);
    ResponseHelper.created(res, "Kunci laporan area berhasil dibuka secara manual.", result);
  }
}
