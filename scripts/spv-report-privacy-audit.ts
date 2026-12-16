import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import type { CookieSmokeClient } from "./cookie-smoke-client.js";
import type { seedSpvDesign } from "./spv-design-e2e-fixture.js";

export async function verifySpvReportPrivacy(prisma: PrismaClient, api: CookieSmokeClient, f: Awaited<ReturnType<typeof seedSpvDesign>>) {
  const otherReport = await prisma.dailyReport.findUniqueOrThrow({ where: { reportNumber: "OTHER-PRIVATE" } });
  const tampered = await api.request(`/fields/supervisor/reports?scope=own&supervisorId=${f.other.id}&pageSize=100`);
  assert.equal(tampered.status, 200);
  assert.deepEqual(tampered.body.data.map((r: { id: string }) => r.id).sort(), [f.late.id, f.onTime.id].sort());
  const crossArea = await api.request(`/fields/supervisor/reports?scope=own&areaId=${f.excluded.id}&supervisorId=${f.other.id}`);
  assert.equal(crossArea.status, 200); assert.equal(crossArea.body.meta.totalItems, 0);
  const detail = await api.request(`/fields/supervisor/reports/${otherReport.id}`);
  assert.equal(detail.status, 404); assert.equal(detail.body.error.code, "RESOURCE_NOT_FOUND");
  assert.ok(!JSON.stringify(detail.body).includes("PRIVATE OTHER"));
  const home = await api.request("/fields/supervisor/home");
  assert.equal(home.status, 200);
  assert.ok(home.body.data.areas.every((r: { area: { id: string } }) => r.area.id === f.area.id));
  assert.ok(home.body.data.reportTasks.every((r: { areaId: string }) => r.areaId === f.area.id));
  const timing = [];
  for (let index = 0; index < 3; index++) {
    const start = performance.now();
    const page = await api.request("/fields/supervisor/reports/my-obligations?page=2&pageSize=10");
    timing.push(Math.round((performance.now() - start) * 100) / 100);
    assert.equal(page.body.meta.totalItems, 13);
    assert.equal(page.body.data.length, 3);
    assert.ok(page.body.data.every((r: { requiredReportDate: string; canCreate: boolean; areaId: string }) => r.requiredReportDate === f.oldestDate && !r.canCreate && r.areaId === f.area.id));
  }
  const oversized = await api.request("/fields/supervisor/reports?pageSize=100000");
  assert.equal(oversized.status, 422);
  assert.equal(oversized.body.error.code, "VALIDATION_ERROR");
  return { actorScope: true, crossArea: true, crossDetail: "404 before hydration", prerequisiteAcrossPages: true, boundedPagination: true, localHttpMilliseconds: timing };
}
