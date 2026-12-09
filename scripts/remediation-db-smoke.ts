import "dotenv/config";
import { prisma } from "../src/core/config/prisma.client.js";
import { DashboardRepository } from "../src/workspaces/office/dashboard/dashboard.repository.js";
import { PaymentRepository } from "../src/workspaces/office/freelance-payments/payment.repository.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { ReportObligationService } from "../src/workspaces/fields/supervisor/reports/report-obligation.service.js";
import { consumeRateLimitBucket } from "../src/core/http/rate-limit.repository.js";

const absentUser = "00000000-0000-0000-0000-000000000000";

async function main() {
try {
  process.stdout.write("projects\n");
  const projects = await ProjectRepository.findManyAndCount({ skip: 0, take: 1, supervisorUserId: absentUser });
  process.stdout.write("assignments\n");
  const assignments = await ReportObligationService.getMyAreasStatus(absentUser);
  process.stdout.write("lateReports\n");
  const lateReports = await ReportObligationService.listMyReportWorkItems(absentUser, { status: "LATE", search: "", page: 1, pageSize: 1 });
  process.stdout.write("dashboardAreas\n");
  const dashboardAreas = await DashboardRepository.findActiveAreasWithDetails();
  process.stdout.write("payment\n");
  const payment = await PaymentRepository.findIdempotentRecord(absentUser, "remediation-smoke");
  const bucket = await consumeRateLimitBucket("remediation-smoke", absentUser, new Date(), 60_000);
  const extension = await prisma.$queryRaw<{ installed: boolean }[]>`
    SELECT EXISTS(SELECT 1 FROM pg_extension WHERE extname = 'pg_stat_statements') AS installed
  `;
  const rateLimitCounts = await prisma.$queryRaw<{ hitCount: number }[]>`
    SELECT hit_count AS "hitCount" FROM rate_limit_buckets ORDER BY hit_count DESC LIMIT 5
  `;
  process.stdout.write(JSON.stringify({
    projectsForAbsentUser: projects[1],
    assignmentsForAbsentUser: assignments.length,
    lateReportsForAbsentUser: lateReports.meta.totalItems,
    dashboardAreaCount: dashboardAreas.length,
    absentPayment: payment === null,
    rateLimitHits: bucket.hits,
    pgStatStatementsInstalled: extension[0]?.installed ?? false,
    highestRateLimitHits: rateLimitCounts.map((row) => row.hitCount),
  }) + "\n");
} finally {
  await prisma.$disconnect();
}
}

main().catch((error: unknown) => {
  process.stderr.write(String(error) + "\n");
  process.exitCode = 1;
});
