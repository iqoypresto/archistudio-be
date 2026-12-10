import { randomUUID } from "node:crypto";
import bcrypt from "bcryptjs";
import type { PrismaClient } from "@prisma/client";
import { addDaysToDateString, toBusinessDateString } from "../src/core/time/business-date.js";
export async function seedManagerAudit(prisma: PrismaClient) {
  const today = toBusinessDateString(new Date()); const start = new Date(addDaysToDateString(today, -28));
  const passwordHash = await bcrypt.hash("SmAuditLocal123!", 4);
  const user = await prisma.user.create({ data: { name: "SM Audit", username: "sm.audit.local", phone: "089000000001", passwordHash, role: "SITE_MANAGER", jobTitle: "Site Manager" } });
  const other = await prisma.user.create({ data: { name: "SM Other", username: "sm.other.local", phone: "089000000002", passwordHash, role: "SITE_MANAGER", jobTitle: "Site Manager" } });
  const supervisor = await prisma.user.create({ data: { name: "SPV Audit", username: "spv.audit.local", phone: "089000000003", passwordHash, role: "SUPERVISOR", jobTitle: "Supervisor" } });
  const project = await prisma.project.create({ data: { code: "AUDIT", name: "Project audit lokal", location: "Local only", clientName: "Dummy", startDate: start, status: "BERJALAN", routineHolidays: [] } });
  const area = await prisma.area.create({ data: { projectId: project.id, code: "A-01", name: "Area kelolaan" } });
  const excluded = await prisma.area.create({ data: { projectId: project.id, code: "A-02", name: "Area terlarang" } });
  await prisma.siteManagerAssignment.create({ data: { areaId: area.id, siteManagerId: user.id, assignedById: user.id, startDate: start } });
  await prisma.siteManagerAssignment.create({ data: { areaId: excluded.id, siteManagerId: other.id, assignedById: other.id, startDate: start } });
  await prisma.areaAssignment.create({ data: { areaId: area.id, supervisorId: supervisor.id, assignedById: user.id, startDate: start } });
  const ownedFile = await readyFile(prisma, user.id, randomUUID(), area.id);
  await prisma.dailyReport.create({ data: { reportNumber: "AUDIT-SPV", areaId: area.id, supervisorId: supervisor.id,
    reportDate: start, reportType: "WORK", submittedAt: new Date(), progressText: "Cuplikan laporan SPV", obstaclesText: "Tidak ada", tomorrowPlanText: "Lanjut", weather: "CERAH", workerCount: 2 } });
  for (const target of [area, excluded]) {
    const expenseId = randomUUID();
    const proof = await prisma.storedFile.create({ data: { purpose: "EXPENSE_PROOF", targetType: "EXPENSE", targetId: expenseId, targetQualifier: target.id,
      uploadedById: supervisor.id, driveFolderId: "local-fixture-no-drive", fileName: "bukti.jpg", mimeType: "image/jpeg", sizeBytes: 100, status: "READY", driveFileId: randomUUID(), uploadedAt: new Date() } });
    await prisma.expense.create({ data: { id: expenseId, projectId: project.id, areaId: target.id, supervisorId: supervisor.id, category: "MEAL", expenseDate: new Date(today), amount: target.id === area.id ? 100000n : 999999n, description: target.id === area.id ? "Pengeluaran berizin" : "RAHASIA AREA LAIN", proofStoredFileId: proof.id } });
  }
  return { user, other, supervisor, project, area, excluded, ownedFile, today };
}
export async function readyFile(prisma: PrismaClient, uploadedById: string, reportId: string, areaId: string) {
  return prisma.storedFile.create({ data: { purpose: "SITE_MANAGER_REPORT_PHOTO", targetType: "SITE_MANAGER_REPORT", targetId: reportId,
    targetQualifier: areaId, uploadedById, driveFolderId: "local-fixture-no-drive", fileName: "foto.jpg", mimeType: "image/jpeg", sizeBytes: 100,
    status: "READY", driveFileId: randomUUID(), uploadedAt: new Date() } });
}
export type ManagerAuditFixture = Awaited<ReturnType<typeof seedManagerAudit>>;
