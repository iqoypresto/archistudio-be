import type { Project, ExternalPayee } from "@prisma/client";
import type { UploadStorageContext } from "../uploads/upload-file-name.helper.js";
import { DriveMigrationRepository as Repository, type MigrationFile } from "./drive-migration.repository.js";

export interface MigrationContext extends UploadStorageContext { projectName?: string; payeeId?: string }
export type ContextResult = { status: "OK"; context: MigrationContext } | { status: "UNMAPPED" | "CONFLICT" };
function projectContext(project: Pick<Project, "id" | "name" | "code">): MigrationContext {
  return { projectId: project.id, projectName: project.name, projectCode: project.code };
}
function payeeContext(payee: Pick<ExternalPayee, "id" | "type" | "name">): MigrationContext {
  return { payeeId: payee.id, payeeType: payee.type, payeeName: payee.name };
}

export function domainContexts(file: MigrationFile): MigrationContext[] {
  const items: MigrationContext[] = [];
  if (file.reportPhoto) {
    const report = file.reportPhoto.report;
    items.push({ ...projectContext(report.area.project), areaCode: report.area.code,
      reportDate: report.reportDate.toISOString().slice(0, 10), photoOrder: file.reportPhoto.sortOrder + 1, reportKind: "SPV" });
  }
  if (file.reportUploadSessionPhoto) {
    const session = file.reportUploadSessionPhoto.session;
    items.push({ ...projectContext(session.area.project), areaCode: session.area.code, reportDate: session.reportDate.toISOString().slice(0, 10), reportKind: "SPV" });
  }
  if (file.siteManagerReportPhoto) {
    const report = file.siteManagerReportPhoto.report;
    items.push({ ...projectContext(report.area.project), areaCode: report.area.code,
      reportDate: (report.type === "WEEKLY" ? report.routineWeekStart : report.eventDate)?.toISOString().slice(0, 10),
      photoOrder: file.siteManagerReportPhoto.position + 1,
      reportKind: report.type === "WEEKLY" ? "SM_WEEKLY" : "SM_URGENT" });
  }
  for (const expense of [file.expensePhoto?.expense, file.expenseProof]) {
    if (expense) items.push({ ...projectContext(expense.area.project), expenseDate: expense.expenseDate.toISOString().slice(0, 10) });
  }
  for (const entry of [file.drawing, file.projectDocument, file.commsEntry]) if (entry) items.push(projectContext(entry.project));
  if (file.paymentRecord) items.push(payeeContext(file.paymentRecord.payee));
  if (file.agentPayment) items.push(payeeContext(file.agentPayment.contract.payee));
  return items;
}

async function targetContext(file: MigrationFile): Promise<MigrationContext | null> {
  if (file.targetType === "PROJECT") {
    const project = await Repository.project(file.targetId); return project ? projectContext(project) : null;
  }
  if (file.targetType === "PAYEE") {
    const payee = await Repository.payee(file.targetId); return payee ? payeeContext(payee) : null;
  }
  if (file.targetType === "EXPENSE" && file.targetQualifier) {
    const area = await Repository.area(file.targetQualifier); return area ? projectContext(area.project) : null;
  }
  const context = file.targetType === "REPORT" ? await Repository.report(file.targetId) :
    file.targetType === "REPORT_UPLOAD_SESSION" ? await Repository.reportSession(file.targetId) :
    file.targetType === "SITE_MANAGER_REPORT" ? await Repository.managerSession(file.targetId) : null;
  if (!context) return null;
  const date = "reportDate" in context ? context.reportDate : context.type === "WEEKLY" ? context.weekStart : context.eventDate;
  return { ...projectContext(context.area.project), areaCode: context.area.code, reportDate: date?.toISOString().slice(0, 10),
    reportKind: "type" in context ? context.type === "WEEKLY" ? "SM_WEEKLY" : "SM_URGENT" : "SPV" };
}

export async function resolveMigrationContext(file: MigrationFile): Promise<ContextResult> {
  const items = domainContexts(file), fallback = await targetContext(file);
  if (fallback) items.push(fallback);
  if (!items.length) return { status: "UNMAPPED" };
  const first = items[0]!;
  if (items.some(item => item.projectId !== first.projectId || item.payeeId !== first.payeeId || item.payeeType !== first.payeeType)) return { status: "CONFLICT" };
  if ((file.purpose === "PAYMENT_PROOF" && !first.payeeType) || (file.purpose !== "PAYMENT_PROOF" && !first.projectId)) return { status: "UNMAPPED" };
  const defined = Object.fromEntries(Object.entries(first).filter(([, value]) => value !== undefined));
  return { status: "OK", context: { ...fallback, ...defined, documentType: file.projectDocument?.type } };
}
