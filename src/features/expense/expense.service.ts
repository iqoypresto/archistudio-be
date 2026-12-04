import { Prisma, Role } from "@prisma/client";
import { addDaysToDateString, parseDateOnlyUtc, toBusinessDateString } from "../../helpers/date.helper.js";
import type { AuthenticatedUser } from "../../types/express.js";
import { ResponseError } from "../../utils/errors/response-error.util.js";
import { ExpenseRepository } from "./expense.repository.js";
import type { ExpenseValidation } from "./expense.validation.js";
import type { z } from "zod";

type CreateExpense = z.infer<typeof ExpenseValidation.BODY.create>;
type ReviseExpense = z.infer<typeof ExpenseValidation.BODY.revise>;
type ListQuery = z.infer<typeof ExpenseValidation.QUERY.list>;

function date(value: string): Date { return parseDateOnlyUtc(value); }
function assertSupervisor(user: AuthenticatedUser): void { if (user.role !== Role.SUPERVISOR) throw new ResponseError("FORBIDDEN"); }
function assertMonday(value: string): void { if (date(value).getUTCDay() !== 1) throw new ResponseError("INVALID_WEEK_START"); }

export class ExpenseService {
  static async create(user: AuthenticatedUser, body: CreateExpense) {
    assertSupervisor(user);
    if (body.expenseDate > toBusinessDateString(new Date(), "Asia/Jakarta")) throw new ResponseError("REPORT_DATE_IN_FUTURE");
    if (!await ExpenseRepository.findProject(body.projectId)) throw new ResponseError("PROJECT_ALREADY_COMPLETED");
    const assignment = await ExpenseRepository.findAssignment(body.areaId, user.id, date(body.expenseDate));
    if (!assignment || assignment.area.projectId !== body.projectId) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const { expenseId, ...fields } = body;
    const row = await ExpenseRepository.create({ id: expenseId, ...fields, supervisorId: user.id, expenseDate: date(body.expenseDate), amount: BigInt(body.amount) });
    if (!row) throw new ResponseError("INVALID_FILE_REFERENCE");
    return ExpenseService.present(row);
  }

  static async list(user: AuthenticatedUser, query: ListQuery) {
    if (query.dateFrom && query.dateTo && query.dateFrom > query.dateTo) throw new ResponseError("VALIDATION_ERROR");
    const supervisorId = user.role === Role.SUPERVISOR ? user.id : undefined;
    const managerId = user.role === Role.SITE_MANAGER ? user.id : undefined;
    const filters = {
      projectId: query.projectId,
      areaId: query.areaId,
      category: query.category,
      search: query.search,
      dateFrom: query.dateFrom ? date(query.dateFrom) : undefined,
      dateTo: query.dateTo ? date(query.dateTo) : undefined,
      supervisorId,
      managerId,
    };
    const [rows, totalItems] = managerId
      ? await ExpenseRepository.findManyForSiteManager(
          {
            managerId,
            projectId: query.projectId,
            areaId: query.areaId,
            category: query.category,
            search: query.search,
            dateFrom: filters.dateFrom,
            dateTo: filters.dateTo,
          },
          (query.page - 1) * query.pageSize,
          query.pageSize,
        )
      : await ExpenseRepository.findMany(filters, (query.page - 1) * query.pageSize, query.pageSize);
    return { data: rows.map(ExpenseService.present), meta: { page: query.page, pageSize: query.pageSize, totalItems, totalPages: Math.ceil(totalItems / query.pageSize), hasNextPage: query.page * query.pageSize < totalItems, hasPreviousPage: query.page > 1 } };
  }

  static async detail(user: AuthenticatedUser, expenseId: string) {
    const row = await ExpenseRepository.findById(expenseId);
    if (!row) throw new ResponseError("RESOURCE_NOT_FOUND");
    ExpenseService.assertReadScope(user, row);
    return ExpenseService.present(row);
  }

  static async weeklySummary(user: AuthenticatedUser, projectId: string, weekStart: string) {
    assertMonday(weekStart);
    const weekEnd = addDaysToDateString(weekStart, 6);
    const supervisorId = user.role === Role.SUPERVISOR ? user.id : undefined;
    const managerId = user.role === Role.SITE_MANAGER ? user.id : undefined;
    const summary = managerId
      ? await ExpenseRepository.weeklySummaryForSiteManager(managerId, projectId, date(weekStart), date(weekEnd))
      : await ExpenseRepository.weeklySummary(projectId, supervisorId, undefined, date(weekStart), date(weekEnd));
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

  static async requestRevision(user: AuthenticatedUser, expenseId: string, reason: string) {
    if (user.role !== Role.SITE_MANAGER) throw new ResponseError("FORBIDDEN");
    const row = await ExpenseRepository.findById(expenseId);
    if (!row) throw new ResponseError("RESOURCE_NOT_FOUND");
    ExpenseService.assertReadScope(user, row);
    if (user.role === Role.SITE_MANAGER && !row.area.siteManagerAssignments.some((item) => item.siteManagerId === user.id && item.startDate <= row.expenseDate && (!item.endDate || item.endDate >= row.expenseDate))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    try { return await ExpenseRepository.requestRevision(expenseId, user.id, reason); }
    catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") throw new ResponseError("EXPENSE_REVISION_REQUEST_EXISTS");
      throw error;
    }
  }

  static async revise(user: AuthenticatedUser, expenseId: string, body: ReviseExpense) {
    assertSupervisor(user);
    const existing = await ExpenseRepository.findById(expenseId);
    if (!existing || existing.supervisorId !== user.id) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    if (!existing.revisionRequests.length) throw new ResponseError("EXPENSE_REVISION_REQUIRED");
    if (body.expenseDate > toBusinessDateString(new Date(), "Asia/Jakarta")) throw new ResponseError("REPORT_DATE_IN_FUTURE");
    const assignment = await ExpenseRepository.findAssignment(body.areaId, user.id, date(body.expenseDate));
    if (!assignment || assignment.area.projectId !== body.projectId || body.projectId !== existing.projectId || body.areaId !== existing.areaId) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    const revised = await ExpenseRepository.revise({ expenseId, editedById: user.id, ...body, expenseDate: date(body.expenseDate), amount: BigInt(body.amount) });
    if (!revised) throw new ResponseError("INVALID_FILE_REFERENCE");
    const row = await ExpenseRepository.findById(expenseId);
    if (!row) throw new ResponseError("RESOURCE_NOT_FOUND");
    return ExpenseService.present(row);
  }

  private static assertReadScope(user: AuthenticatedUser, row: { supervisorId: string; area: { siteManagerAssignments: { siteManagerId: string; startDate: Date; endDate: Date | null }[] }; expenseDate: Date }) {
    if (user.role === Role.SUPERVISOR && row.supervisorId !== user.id) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
    if (![Role.SUPERVISOR, Role.SITE_MANAGER, Role.OWNER, Role.ADMIN].includes(user.role)) throw new ResponseError("FORBIDDEN");
    if (user.role === Role.SITE_MANAGER && !row.area.siteManagerAssignments.some((item) => item.siteManagerId === user.id && item.startDate <= row.expenseDate && (!item.endDate || item.endDate >= row.expenseDate))) throw new ResponseError("AREA_SCOPE_FORBIDDEN");
  }

  private static present<T extends { amount: bigint; proofStoredFileId: string }>(row: T) {
    return { ...row, amount: row.amount.toString(), proofContentPath: `/files/${row.proofStoredFileId}/content` };
  }
}
