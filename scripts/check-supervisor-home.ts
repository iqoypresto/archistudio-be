import assert from "node:assert/strict";
import { prisma } from "../src/core/config/prisma.client.js";
import { SupervisorHomeService } from "../src/workspaces/fields/supervisor/home/home.service.js";
import { ReportObligationService } from "../src/workspaces/fields/supervisor/reports/report-obligation.service.js";

/** Read-only reconciliation against the configured DB. Does not submit or mutate reports. */
async function main() {
  const username = process.argv[2];
  if (!username) throw new Error("Usage: tsx scripts/check-supervisor-home.ts <username>");
  const user = await prisma.user.findFirst({ where: { username, role: "SUPERVISOR", deletedAt: null }, select: { id: true } });
  if (!user) throw new Error("Supervisor tidak ditemukan.");
  const now = new Date();
  const home = await SupervisorHomeService.get(user.id, now);
  const obligations = await ReportObligationService.listMyReportWorkItems(user.id, { status: "ALL", search: "", page: 1, pageSize: 100 }, now);
  const pending = home.reportTasks.reduce((count, area) => count + area.pendingDates.length, 0);
  assert.equal(home.assignmentSummary.missing, pending, "Home harus sama dengan seluruh pendingDates, termasuk minggu sebelumnya dan hari ini.");
  process.stdout.write(JSON.stringify({ username, checkedAt: now.toISOString(), assignmentSummary: home.assignmentSummary,
    pendingDatesCount: pending, workItemsTotalIncludingLateSubmitted: obligations.meta.totalItems, reconciled: true }, null, 2) + "\n");
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : "Reconciliation failed"}\n`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
