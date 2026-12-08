import type { AuthenticatedUser } from "../../core/security/express.js";
import { ReportReadService } from "./report-read.service.js";
import type { DailyReportDetail, ListReportsQuery } from "./report.type.js";

export class ReportService {
  /** Mengambil daftar laporan terkirim berpaginasi sesuai cakupan role (BR-03). */
  static async listReports(query: ListReportsQuery, user: AuthenticatedUser) {
    return ReportReadService.list(query, user);
  }

  /** Detail laporan historis tetap tersedia sesuai scope pengguna (BR-03, BR-25). */
  static async getReportById(reportId: string, user: AuthenticatedUser): Promise<DailyReportDetail> {
    return ReportReadService.detail(reportId, user);
  }

}
