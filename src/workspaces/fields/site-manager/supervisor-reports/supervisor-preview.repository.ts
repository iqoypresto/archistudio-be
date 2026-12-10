import { Prisma } from "@prisma/client";
import { prisma } from "../../../../core/config/prisma.client.js";
import { parseDateOnlyUtc, toBusinessDateString } from "../../../../core/time/business-date.js";
export class SupervisorPreviewRepository {
  static forReports(ids: string[], userId: string) {
    if (!ids.length) return Promise.resolve([]);
    const today = parseDateOnlyUtc(toBusinessDateString(new Date()));
    return prisma.$queryRaw<{ id: string; preview: string }[]>(Prisma.sql`
      SELECT r.id,LEFT(COALESCE(r.progress_text,r.no_work_reason,''),200) AS preview FROM daily_reports r
      JOIN areas a ON a.id=r.area_id JOIN projects p ON p.id=a.project_id
      WHERE r.id IN (${Prisma.join(ids)}) AND a.deleted_at IS NULL AND p.deleted_at IS NULL
      AND EXISTS (SELECT 1 FROM site_manager_assignments sm WHERE sm.area_id=r.area_id AND sm.site_manager_id=${userId}
        AND sm.start_date<=${today} AND (sm.end_date IS NULL OR sm.end_date>=${today}))`);
  }
}
