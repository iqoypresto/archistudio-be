import assert from "node:assert/strict";
import type { PrismaClient } from "@prisma/client";
import type { ManagerAuditFixture } from "./site-manager-audit-fixture.js";
import { CookieSmokeClient } from "./cookie-smoke-client.js";
export async function verifyManagerHttp(prisma: PrismaClient, f: ManagerAuditFixture) {
  const { app } = await import("../src/app.js");
  const server = app.listen(4318, "127.0.0.1"); await new Promise<void>(done => server.once("listening", done));
  try {
    const base = "http://127.0.0.1:4318/api/v1"; const origin = "http://127.0.0.1:4317";
    const manager = new CookieSmokeClient(base, origin); const other = new CookieSmokeClient(base, origin); const spv = new CookieSmokeClient(base, origin);
    const login = (client: CookieSmokeClient, username: string) => client.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ identifier: username, password: "SmAuditLocal123!" }) });
    assert.equal((await fetch(`${base}/fields/site-manager/home`)).status, 401);
    assert.equal((await login(manager, f.user.username)).status, 200);
    assert.equal((await login(other, f.other.username)).status, 200);
    assert.equal((await login(spv, f.supervisor.username)).status, 200);
    assert.equal((await spv.request("/fields/site-manager/home")).status, 403);
    const home = await manager.request("/fields/site-manager/home"); assert.equal(home.status, 200); assert.equal(home.body.data.summary.areaCount, 1); assert.equal(home.body.data.summary.projectCount, 1);
    const projects = await manager.request("/fields/site-manager/projects/managed"); assert.equal(projects.status, 200); assert.equal(projects.body.data.length, 1);
    const legacyProject = await manager.request(`/fields/site-manager/projects/${f.project.id}`);
    assert.equal(legacyProject.body.data._count.areas, 1);
    const monday = new Date(f.today); monday.setUTCDate(monday.getUTCDate() - (monday.getUTCDay() + 6) % 7);
    const exportPath = `/fields/site-manager/expenses/export.xlsx?projectId=${f.project.id}&weekStart=${monday.toISOString().slice(0, 10)}`;
    const workbook = await manager.requestBytes(exportPath);
    assert.equal(workbook.status, 200); assert.equal(workbook.bytes.subarray(0, 2).toString(), "PK");
    assert.equal(workbook.contentType, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet");
    assert.equal((await manager.request(exportPath + `&areaId=${f.excluded.id}`)).status, 403);
    const reportList = await manager.request("/fields/site-manager/reports"); assert.equal(reportList.status, 200);
    assert.ok(reportList.body.data.every((r: Record<string, unknown>) => !("bodyBlocks" in r) && !("photos" in r)));
    const obligations = await manager.request("/fields/site-manager/reports/obligations?pageSize=1"); assert.equal(obligations.status, 200); assert.equal(obligations.body.data.items.length, 1);
    const spvList = await manager.request("/fields/site-manager/supervisor-reports?page=1&pageSize=1"); assert.equal(spvList.status, 200); assert.equal(spvList.body.data[0].preview, "Cuplikan laporan SPV");
    const foreign = await other.request(`/fields/site-manager/supervisor-reports/${spvList.body.data[0].id}`); assert.equal(foreign.status, 403);
    const fileResponse = await other.request(`/files/${f.ownedFile.id}/content`, { headers: { "If-None-Match": "*" } });
    assert.ok([403, 404].includes(fileResponse.status));
    const attached = await prisma.siteManagerReportPhoto.findFirstOrThrow({ where: { report: { authorId: f.user.id } } });
    assert.equal((await manager.requestBytes(`/files/${attached.storedFileId}/content`, { "If-None-Match": "*" })).status, 304);
    assert.equal((await other.request(`/files/${attached.storedFileId}/content`, { headers: { "If-None-Match": "*" } })).status, 403);
    const excludedExpense = await prisma.expense.findFirstOrThrow({ where: { areaId: f.excluded.id } });
    assert.equal((await manager.request(`/files/${excludedExpense.proofStoredFileId}/content`, { headers: { "If-None-Match": "*" } })).status, 403);
    const anonymousMutate = await fetch(`${base}/fields/site-manager/reports/upload-sessions`, { method: "POST", headers: { Origin: origin, "Content-Type": "application/json" }, body: "{}" }); assert.ok([401, 403].includes(anonymousMutate.status));
    await prisma.user.update({ where: { id: f.user.id }, data: { isActive: false } });
    assert.equal((await manager.request("/fields/site-manager/home")).status, 401);
    await prisma.user.update({ where: { id: f.user.id }, data: { isActive: true } });
    process.stdout.write("PASS real HTTP: cookie login/CSRF; role isolation; grouped Home/Project; paginated summary DTO; SPV scope; file denial before 304; disabled session\n");
  } finally { await new Promise<void>((done, reject) => server.close(error => error ? reject(error) : done())); }
}
