import assert from "node:assert/strict";
import { Prisma } from "@prisma/client";
import { prisma } from "../src/core/config/prisma.client.js";
import { assignmentSummarySql } from "../src/shared/reporting/report-summary.repository.js";

/** SELECT-only fixtures: CTEs shadow business tables. No schema/data is created or changed. */
async function check(name: string, options: { start?: string; projectStart?: string; end?: string; projectEnd?: string;
  status?: string; archived?: boolean; holidays?: number[]; reports?: { day: string; late: boolean }[]; now?: string }, expected: { onTime: number; late: number; missing: number }) {
  const reports = (options.reports ?? []).map((item, index) => ({ id: String(index), area_id: "a", supervisor_id: "spv", report_date: item.day, is_late: item.late, status: "SUBMITTED" }));
  const [result] = await prisma.$queryRaw<typeof expected[]>(Prisma.sql`
    WITH projects AS (
      SELECT 'p'::text AS id, ${options.projectStart ?? "2026-12-01"}::date AS start_date,
        ${options.projectEnd ?? null}::date AS end_date, ARRAY[${options.holidays?.length === 0 ? Prisma.empty : Prisma.join(options.holidays ?? [0])}]::integer[] AS routine_holidays,
        NULL::timestamptz AS deleted_at, ${options.archived ? "2026-12-08" : null}::timestamptz AS archived_at,
        ${options.status ?? "BERJALAN"}::text AS status
    ), areas AS (SELECT 'a'::text AS id, 'p'::text AS project_id, NULL::timestamptz AS deleted_at),
    area_assignments AS (SELECT 'a'::text AS area_id, 'spv'::text AS supervisor_id,
      ${options.start ?? "2026-12-07"}::date AS start_date, ${options.end ?? null}::date AS end_date),
    daily_reports AS (SELECT * FROM jsonb_to_recordset(${JSON.stringify(reports)}::jsonb)
      AS r(id text, area_id text, supervisor_id text, report_date date, is_late boolean, status text)),
    ${assignmentSummarySql("spv", new Date(options.now ?? "2026-12-09T03:00:00Z"))}
  `);
  assert.deepEqual(result, expected, name);
  process.stdout.write(`PASS ${name}\n`);
}
async function main() {
  await check("tepat waktu, terlambat, dan hari ini belum dikirim", { reports: [{ day: "2026-12-07", late: false }, { day: "2026-12-08", late: true }] }, { onTime: 1, late: 1, missing: 1 });
  await check("minggu sebelumnya tetap masuk; hari libur tidak dihitung", { start: "2026-12-01" }, { onTime: 0, late: 0, missing: 8 });
  await check("assignment baru tidak mewarisi kewajiban sebelum mulai", { start: "2026-12-09" }, { onTime: 0, late: 0, missing: 1 });
  await check("project mulai sesudah assignment", { projectStart: "2026-12-09" }, { onTime: 0, late: 0, missing: 1 });
  await check("assignment mendatang belum memiliki kewajiban", { start: "2026-12-10" }, { onTime: 0, late: 0, missing: 0 });
  await check("assignment berakhir tidak menjadi konteks aktif", { end: "2026-12-08" }, { onTime: 0, late: 0, missing: 0 });
  await check("project selesai tidak dihitung", { status: "SELESAI" }, { onTime: 0, late: 0, missing: 0 });
  await check("project arsip tidak dihitung", { archived: true }, { onTime: 0, late: 0, missing: 0 });
  await check("tanggal hari ini mengikuti WIB setelah tengah malam", { start: "2026-12-09", now: "2026-12-08T17:01:00Z" }, { onTime: 0, late: 0, missing: 1 });
  await check("tanggal akhir project membatasi kewajiban", { projectEnd: "2026-12-08" }, { onTime: 0, late: 0, missing: 2 });
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : "Fixture check failed"}\n`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
