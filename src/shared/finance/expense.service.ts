import { Role } from "@prisma/client";
import { addDaysToDateString, parseDateOnlyUtc } from "../../core/time/business-date.js";
import type { AuthenticatedUser } from "../../core/security/express.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { ExpenseContextService } from "./expense-context.service.js";
import { ExpenseRepository } from "./expense.repository.js";
import type { ExpenseValidation } from "./expense.validation.js";
import type { z } from "zod";

type CreateExpense = z.infer<typeof ExpenseValidation.BODY.create>;
type ListQuery = z.infer<typeof ExpenseValidation.QUERY.list>;

function date(value: string): Date { return parseDateOnlyUtc(value); }
function assertSupervisor(user: AuthenticatedUser): void { if (user.role !== Role.SUPERVISOR) throw new ResponseError("FORBIDDEN"); }
function assertMonday(value: string): void { if (date(value).getUTCDay() !== 1) throw new ResponseError("INVALID_WEEK_START"); }

export class ExpenseService {
  static async create(user: AuthenticatedUser, body: CreateExpense) {
    assertSupervisor(user);
    const context = await ExpenseContextService.resolve(user.id, body.expenseDate, body);
    const { expenseId, ...fields } = body;
    const row = await ExpenseRepository.create({ id: expenseId, ...fields, ...context,
      supervisorId: user.id, expenseDate: date(body.expenseDate), amount: BigInt(body.amount) });
    if (!row) throw new ResponseError("INVALID_FILE_REFERENCE");
    return ExpenseService.present(row);
  }

  static async list(user: AuthenticatedUser, query: ListQuery) {
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) throw new ResponseError("VALIDATION_ERROR");
    const supervisorId = user.role === Role.SUPERVISOR ? user.id : undefined;
    const managerId = user.role === Role.SITE_MANAGER ? user.id : undefined;
    const filters = { ...query, dateFrom: query.dateFrom ? date(query.dateFrom) : undefined, dateTo: query.dateTo ? date(query.dateTo) : undefined, supervisorId, managerId };
    const [rows, totalItems] = managerId
      ? await ExpenseRepository.findManyForSiteManager({ managerId, sortBy: query.sortBy, projectId: query.projectId, areaId: query.areaId, category: query.category, dateFrom: filters.dateFrom, dateTo: filters.dateTo }, (query.page - 1) * query.pageSize, query.pageSize)
      : await ExpenseRepository.findMany(filters, (query.page - 1) * query.pageSize, query.pageSize);
    return { data: rows.map(row => ExpenseService.present(row)), meta: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.ceil(totalItems / query.pageSize), hasNextPage: query.page * query.pageSize < totalItems, hasPreviousPage: query.page > 1 } };
  }

  static async detail(user: AuthenticatedUser, expenseId: string) {
    const row = await ExpenseRepository.findById(expenseId, user.role === Role.SUPERVISOR ? user.id : undefined);
    if (!row || row.area.deletedAt || row.area.project?.deletedAt) throw new ResponseError("RESOURCE_NOT_FOUND");
    ExpenseService.assertReadScope(user, row);
    const result = ExpenseService.present(row);
    const files = await ExpenseRepository.proofMetadata(result.proofPhotos.map(photo => photo.storedFileId));
    const byId = new Map(files.map(file => [file.id, file]));
    return { ...result, proofPhotos: result.proofPhotos.map(photo => {
      const file = byId.get(photo.storedFileId);
      return { ...photo, fileName: file?.fileName ?? null, sizeBytes: file?.sizeBytes ?? null, uploadedAt: file?.uploadedAt ?? null };
    }) };
  }

  static async weeklySummary(user: AuthenticatedUser, projectId: string, weekStart: string, areaId?: string) {
    assertMonday(weekStart);
    const weekEnd = addDaysToDateString(weekStart, 6);
    const supervisorId = user.role === Role.SUPERVISOR ? user.id : undefined;
    const managerId = user.role === Role.SITE_MANAGER ? user.id : undefined;
    const summary = managerId
      ? await ExpenseRepository.weeklySummaryForSiteManager(managerId, projectId, date(weekStart), date(weekEnd), areaId)
      : await ExpenseRepository.weeklySummary(projectId, supervisorId, undefined, date(weekStart), date(weekEnd), areaId);
    return { ...summary, weekStart, weekEnd, categories: summary.categories.map((item) => ({ ...item, percentage: summary.totalAmount === "0" ? 0 : Number((BigInt(item.amount) * 10000n / BigInt(summary.totalAmount))) / 100 })) };
  }

  static async exportCsv(user: AuthenticatedUser, projectId: string, weekStart: string) {
    if (user.role === Role.SUPERVISOR) throw new ResponseError("FORBIDDEN");
    assertMonday(weekStart);
    const from = date(weekStart);
    const to = date(addDaysToDateString(weekStart, 6));
    const managerId = user.role === Role.SITE_MANAGER ? user.id : undefined;
    const [rows] = managerId
      ? await ExpenseRepository.findManyForSiteManager({ managerId, projectId, dateFrom: from, dateTo: to }, 0, 5001)
      : await ExpenseRepository.findMany({ projectId, dateFrom: from, dateTo: to }, 0, 5001);
    if (rows.length > 5000) throw new ResponseError("EXPENSE_EXPORT_TOO_LARGE");
    const safe = (value: string) => {
      const escaped = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
      return `"${escaped.replace(/"/g, '""')}"`;
    };
    const heading = ["Tanggal", "Proyek", "Area", "Supervisor", "Kategori", "Keterangan", "Nominal (Rp)"];
    const lines = rows.map((row) => [row.expenseDate.toISOString().slice(0, 10), row.project.name, row.area.name, row.supervisor.name, row.category, row.description, row.amount.toString()].map(safe).join(","));
    return `\uFEFF${[heading.map(safe).join(","), ...lines].join("\r\n")}`;
  }

  private static assertReadScope(user: AuthenticatedUser, row: { supervisorId: string; area: { siteManagerAssignments: { siteManagerId: string; startDate: Date; endDate: Date | null }[] }; expenseDate: Date }) {
    if (user.role === Role.SUPERVISOR && row.supervisorId !== user.id) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    if (![Role.SUPERVISOR, Role.SITE_MANAGER, Role.OWNER, Role.ADMIN].includes(user.role)) throw new ResponseError("FORBIDDEN");
    if (user.role === Role.SITE_MANAGER && !row.area.siteManagerAssignments.some((item) => item.siteManagerId === user.id && item.startDate <= row.expenseDate && (!item.endDate || item.endDate >= row.expenseDate))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  }

  private static present<T extends { amount: bigint; proofStoredFileId: string; proofs?: { storedFileId: string; sortOrder: number }[]; area: { id: string; code: string; name: string } }>(row: T) {
    const { amount, area, proofs, ...fields } = row;
    return { ...fields, area: { id: area.id, code: area.code, name: area.name }, amount: amount.toString(), proofContentPath: `/files/${row.proofStoredFileId}/content`,
      proofPhotos: (proofs?.length ? proofs : [{ storedFileId: row.proofStoredFileId, sortOrder: 0 }]).map(photo => ({ ...photo, contentPath: `/files/${photo.storedFileId}/content` })) };
  }
}
