import bcrypt from "bcryptjs";
import { randomUUID } from "node:crypto";
import type { PrismaClient } from "@prisma/client";
import { toBusinessDateString, addDaysToDateString } from "../src/core/time/business-date.js";
export async function seedSpvDesign(prisma: PrismaClient) {
  const today = toBusinessDateString(new Date());
  const date = (offset: number) => new Date(addDaysToDateString(today, offset));
  const passwordHash = await bcrypt.hash("SpvLocalAudit123!", 4);
  const owner = await prisma.user.create({ data: { name: "Owner dummy", username: "owner.design", phone: "08900901001", passwordHash, role: "OWNER" } });
  const spv = await prisma.user.create({ data: { name: "Supervisor Uji Desain", username: "spv.design", phone: "08900901002", passwordHash, role: "SUPERVISOR" } });
  const other = await prisma.user.create({ data: { name: "Supervisor Lain", username: "other.design", phone: "08900901003", passwordHash, role: "SUPERVISOR" } });
  const sm = await prisma.user.create({ data: { name: "SM Uji Desain", username: "sm.design", phone: "08900901004", passwordHash, role: "SITE_MANAGER" } });
  const project = await prisma.project.create({ data: { code: "SPVTEST", name: "Project Pengujian Desain Supervisor Nama Panjang", clientName: "Dummy", location: "Lokal", status: "BERJALAN", startDate: date(-14), routineHolidays: [] } });
  const area = await prisma.area.create({ data: { projectId: project.id, code: "A01", name: "Area Konstruksi Utama Nama Panjang" } });
  const excluded = await prisma.area.create({ data: { projectId: project.id, code: "B02", name: "Area Supervisor Lain" } });
  await prisma.areaAssignment.createMany({ data: [
    { areaId: area.id, supervisorId: spv.id, assignedById: owner.id, startDate: date(-14) },
    { areaId: excluded.id, supervisorId: other.id, assignedById: owner.id, startDate: date(-14) },
  ] });
  await prisma.siteManagerAssignment.create({ data: { areaId: area.id, siteManagerId: sm.id, assignedById: owner.id, startDate: date(-14) } });
  const late = await prisma.dailyReport.create({ data: { reportNumber: "LATE-OWN", areaId: area.id, supervisorId: spv.id, reportDate: date(-13), reportType: "NO_WORK", noWorkReason: "LAPORAN TERKIRIM TERLAMBAT", isLate: true, submittedAt: new Date() } });
  const onTime = await prisma.dailyReport.create({ data: { reportNumber: "ONTIME-OWN", areaId: area.id, supervisorId: spv.id, reportDate: date(-12), reportType: "NO_WORK", noWorkReason: "LAPORAN TEPAT WAKTU", submittedAt: date(-12) } });
  await prisma.dailyReport.create({ data: { reportNumber: "OTHER-PRIVATE", areaId: excluded.id, supervisorId: other.id, reportDate: date(-13), reportType: "NO_WORK", noWorkReason: "PRIVATE OTHER", isLate: true, submittedAt: new Date() } });
  const session = await prisma.reportUploadSession.create({ data: { areaId: area.id, supervisorId: spv.id, reportDate: date(-14), expiresAt: new Date(Date.now() + 3600000) } });
  const file = await prisma.storedFile.create({ data: { purpose: "REPORT_PHOTO", targetType: "REPORT_UPLOAD_SESSION", targetId: session.id, targetQualifier: area.id, uploadedById: spv.id,
    driveFolderId: "dummy-no-drive", driveFileId: randomUUID(), status: "READY", fileName: "fixture.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedAt: new Date() } });
  await prisma.reportUploadSessionPhoto.create({ data: { sessionId: session.id, storedFileId: file.id } });
  const expenseId = randomUUID();
  const proof = await prisma.storedFile.create({ data: { purpose: "EXPENSE_PROOF", targetType: "EXPENSE", targetId: expenseId, targetQualifier: area.id, uploadedById: spv.id,
    driveFolderId: "dummy-no-drive", driveFileId: randomUUID(), status: "READY", fileName: "proof.jpg", mimeType: "image/jpeg", sizeBytes: 100, uploadedAt: new Date() } });
  await prisma.expense.create({ data: { id: expenseId, projectId: project.id, areaId: area.id, supervisorId: spv.id, category: "MATERIAL_SUPPLIES", expenseDate: new Date(today), amount: 123456n, description: "Material pengujian lokal", proofStoredFileId: proof.id } });
  const drawingId = randomUUID();
  const drawingFile = await prisma.storedFile.create({ data: { purpose: "DRAWING", targetType: "PROJECT", targetId: project.id, uploadedById: owner.id,
    driveFolderId: "dummy-no-drive", driveFileId: randomUUID(), status: "READY", fileName: "Gambar struktur dengan nama panjang.pdf", mimeType: "application/pdf", sizeBytes: 10240, uploadedAt: new Date() } });
  await prisma.drawing.create({ data: { id: drawingId, projectId: project.id, storedFileId: drawingFile.id } });
  return { today, oldestDate: addDaysToDateString(today, -14), project, area, excluded, spv, other, sm, owner, late, onTime, session, file, pendingCount: 13 };
}
