import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import type { ManagerAuditFixture } from "./site-manager-audit-fixture.js";
import type { CookieSmokeClient } from "./cookie-smoke-client.js";
import { addDaysToDateString } from "../src/core/time/business-date.js";

export async function verifySupervisorReader(prisma: PrismaClient, f: ManagerAuditFixture, manager: CookieSmokeClient, other: CookieSmokeClient, spv: CookieSmokeClient) {
  const path = "/fields/site-manager/supervisor-reports";
  const area = await prisma.area.create({ data: { projectId: f.project.id, code: "PAGING", name: "Area pagination" } });
  const assignment = await prisma.siteManagerAssignment.create({ data: { areaId: area.id, siteManagerId: f.user.id, assignedById: f.user.id, startDate: new Date(f.today) } });
  await prisma.dailyReport.create({ data: { reportNumber: "AUDIT-SPV-PAGING-SECOND", areaId: f.area.id, supervisorId: f.supervisor.id, reportDate: new Date(f.today), reportType: "WORK", status: "SUBMITTED", progressText: "PAGINATION SAME DATE", submittedAt: new Date() } });
  const report = await prisma.dailyReport.create({ data: { reportNumber: "AUDIT-SPV-PAGING", areaId: area.id, supervisorId: f.supervisor.id, reportDate: new Date(f.today), reportType: "WORK", status: "SUBMITTED", progressText: "PAGINATION OWN", submittedAt: new Date() } });
  const foreign = await prisma.dailyReport.create({ data: { reportNumber: "AUDIT-SPV-FOREIGN", areaId: f.excluded.id, supervisorId: f.supervisor.id, reportDate: new Date(f.today), reportType: "WORK", status: "SUBMITTED", progressText: "SECRET FOREIGN PREVIEW", submittedAt: new Date() } });
  const file = await prisma.storedFile.create({ data: { purpose: "REPORT_PHOTO", targetType: "REPORT", targetId: report.id, uploadedById: f.supervisor.id, driveFolderId: "local-no-drive", driveFileId: randomUUID(), fileName: "dummy.jpg", mimeType: "image/jpeg", sizeBytes: 100, status: "READY", uploadedAt: new Date() } });
  await prisma.reportPhoto.create({ data: { reportId: report.id, storedFileId: file.id, sortOrder: 0 } });
  const listPath = `${path}?reportDate=${f.today}&sortBy=reportDate&sortOrder=desc&pageSize=1`;
  const first = await manager.request(`${listPath}&page=1`); const second = await manager.request(`${listPath}&page=2`);
  assert.equal(first.status, 200); assert.equal(second.status, 200); assert.equal(first.body.meta.totalItems, 2);
  const expected = (await prisma.dailyReport.findMany({ where: { areaId: { in: [f.area.id, area.id] }, reportDate: new Date(f.today) }, orderBy: { id: "desc" }, select: { id: true } })).map(r => r.id);
  assert.deepEqual([first.body.data[0].id, second.body.data[0].id], expected);
  assert.deepEqual((await manager.request(`${listPath}&page=1`)).body.data, first.body.data);
  assert.ok(!JSON.stringify(first.body).includes("SECRET FOREIGN"));
  assert.equal((await manager.request(`${path}?areaId=${f.excluded.id}`)).body.meta.totalItems, 0);
  assert.equal((await manager.request(`${path}?reportDate=${addDaysToDateString(f.today, -100)}`)).body.meta.totalItems, 0);
  for (const invalid of ["reportDate=2026-02-31", "page=0"]) {
    const response = await manager.request(`${path}?${invalid}`);
    assert.equal(response.status, 422); assert.equal(response.body.error.code, "VALIDATION_ERROR");
  }
  assert.equal((await manager.request(`${path}/${report.id}`)).body.data.photos.length, 1);
  assert.equal((await manager.request(`${path}/${foreign.id}`)).status, 403);
  assert.equal((await other.request(`${path}/${report.id}`)).status, 403);
  assert.equal((await spv.request(path)).status, 403);
  for (const variant of ["thumb", "full"]) {
    const content = `/files/${file.id}/content?variant=${variant}`;
    assert.equal((await manager.requestBytes(content, { "If-None-Match": "*" })).status, 304);
    assert.equal((await other.requestBytes(content, { "If-None-Match": "*" })).status, 403);
  }
  async function assertRevoked() {
    assert.equal((await manager.request(`${path}?areaId=${area.id}`)).body.meta.totalItems, 0);
    assert.ok([403, 404].includes((await manager.request(`${path}/${report.id}`)).status));
    assert.ok([403, 404].includes((await manager.requestBytes(`/files/${file.id}/content?variant=thumb`, { "If-None-Match": "*" })).status));
  }
  await prisma.siteManagerAssignment.update({ where: { id: assignment.id }, data: { startDate: new Date(addDaysToDateString(f.today, -2)), endDate: new Date(addDaysToDateString(f.today, -1)) } }); await assertRevoked();
  await prisma.siteManagerAssignment.update({ where: { id: assignment.id }, data: { startDate: new Date(addDaysToDateString(f.today, 1)), endDate: null } }); await assertRevoked();
  await prisma.siteManagerAssignment.update({ where: { id: assignment.id }, data: { startDate: new Date(f.today) } });
  await prisma.area.update({ where: { id: area.id }, data: { deletedAt: new Date() } }); await assertRevoked();
  await prisma.area.update({ where: { id: area.id }, data: { deletedAt: null } });
  await prisma.project.update({ where: { id: f.project.id }, data: { deletedAt: new Date() } }); await assertRevoked();
  await prisma.project.update({ where: { id: f.project.id }, data: { deletedAt: null } });
  process.stdout.write("PASS HTTP SPV reader: stable pagination/date/area filters; foreign/ended/future/deleted scope denied in list/detail/private photo, including conditional cache requests\n");
}
