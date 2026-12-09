import assert from "node:assert/strict";
import { setTimeout as delay } from "node:timers/promises";
import type { Prisma, PrismaClient } from "@prisma/client";
import type { Pool } from "pg";

export async function verifyAssignmentLocks(pool: Pool, prisma: PrismaClient) {
  const { lockSubmissionScope } = await import("../src/shared/reporting/report-scope-lock.repository.js");
  const area = await prisma.area.findFirstOrThrow();
  for (const target of ["assignment", "project"]) {
    const reader = await pool.connect(); const writer = await pool.connect();
    try {
      await reader.query("BEGIN");
      const adapter = { $queryRaw: async (query: Prisma.Sql) => (await reader.query(query.text, query.values)).rows };
      assert.equal(await lockSubmissionScope(adapter as unknown as Prisma.TransactionClient, area.id), true);
      const pid = (await writer.query<{ pid: number }>("SELECT pg_backend_pid() AS pid")).rows[0]!.pid;
      const pending = target === "assignment"
        ? writer.query("UPDATE area_assignments SET updated_at = now() WHERE area_id = $1", [area.id])
        : writer.query("UPDATE projects SET name = name WHERE id = $1", [area.projectId]);
      const outcome = pending.then(() => true, (error: unknown) => error);
      await waitForLock(pool, pid);
      await reader.query("COMMIT");
      assert.equal(await outcome, true);
    } finally { await reader.query("ROLLBACK"); reader.release(); writer.release(); }
  }
}

async function waitForLock(pool: Pool, pid: number) {
  for (let attempt = 0; attempt < 100; attempt += 1) {
    const row = await pool.query<{ waiting: boolean }>("SELECT EXISTS(SELECT 1 FROM pg_locks WHERE pid = $1 AND NOT granted) AS waiting", [pid]);
    if (row.rows[0]?.waiting) return;
    await delay(10);
  }
  throw new Error("Writer did not wait for the report scope lock");
}

export async function verifyLongHistory(pool: Pool, prisma: PrismaClient) {
  const { ReportWorkItemRepository } = await import("../src/workspaces/fields/supervisor/reports/report-work-item.repository.js");
  const { ReportAreaStatusRepository } = await import("../src/workspaces/fields/supervisor/reports/report-area-status.repository.js");
  const { submissionContext } = await import("../src/shared/reporting/report-schedule.repository.js");
  const { toBusinessDateString } = await import("../src/core/time/business-date.js");
  const user = await prisma.user.findFirstOrThrow(); const project = await prisma.project.findFirstOrThrow();
  const today = toBusinessDateString(new Date());
  const startDate = new Date(`${today}T00:00:00Z`); startDate.setUTCDate(startDate.getUTCDate() - 1000);
  await prisma.project.update({ where: { id: project.id }, data: { startDate } });
  const area = await prisma.area.create({ data: { projectId: project.id, code: "BENCH", name: "History" } });
  await prisma.areaAssignment.create({ data: { areaId: area.id, supervisorId: user.id, startDate, assignedById: user.id } });
  await pool.query(`INSERT INTO daily_reports(id, report_number, area_id, supervisor_id, report_date, updated_at)
    SELECT 'history-' || i, 'history-' || i, $1, $2, $3::date - i, now() FROM generate_series(1,1000) i WHERE i <> 3`, [area.id, user.id, today]);
  const list = await ReportWorkItemRepository.list(user.id, { status: "ALL", page: 1, pageSize: 1 }, new Date());
  assert.equal(list.items.length, 1); assert.equal(list.meta.totalItems, 2);
  assert.equal(list.items[0]?.canCreate, true);
  const status = (await ReportAreaStatusRepository.list(user.id, new Date())).find((item) => item.areaId === area.id);
  assert.equal(status?.pendingDates.length, 2);
  const context = await submissionContext(prisma, area.id, today, user.id);
  assert.equal(context?.reports.length, 0);
  assert.equal(context && "nextRequiredReportDate" in context ? context.nextRequiredReportDate : null, status?.nextAllowedReportDate);
  await pool.query("ANALYZE daily_reports");
  const plan = await pool.query(`EXPLAIN (ANALYZE, BUFFERS, FORMAT JSON)
    SELECT id FROM daily_reports WHERE area_id = $1 AND report_date = $2::date`, [area.id, today]);
  const details = plan.rows[0]["QUERY PLAN"][0];
  assert.match(details.Plan["Node Type"], /Index/);
  process.stdout.write(`Long history: 999 rows; page=1, total=2; ${details.Plan["Node Type"]}; execution=${details["Execution Time"]} ms\n`);
}
