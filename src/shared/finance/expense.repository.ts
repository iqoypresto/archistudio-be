import { ExpenseCategory, Prisma, StoragePurpose, StorageTargetType, StoredFileStatus } from "@prisma/client";
import { prisma } from "../../core/config/prisma.client.js";
import { ResponseError } from "../../core/errors/response-error.util.js";
import { lockUploadFiles } from "../uploads/upload-lock.repository.js";
import { assertExpenseWriteScope } from "./expense-write.guard.js";
import type { SharedExpenseExportRow } from "./export/xlsx-data.js";

const expenseListSelect = {
  id: true, projectId: true, areaId: true, supervisorId: true, category: true,
  expenseDate: true, amount: true, description: true, proofStoredFileId: true,
  createdAt: true, updatedAt: true,
  proofs: { orderBy: { sortOrder: "asc" as const }, select: { storedFileId: true, sortOrder: true } },
  project: { select: { id: true, code: true, name: true } },
  area: { select: { id: true, code: true, name: true } },
  supervisor: { select: { id: true, name: true } },
};

const expenseSelect = { ...expenseListSelect, area: { select: { id: true, code: true, name: true,
  siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } } } } };

function resolveFindManyOrder(sortBy?: "newest" | "oldest" | "highest"): Prisma.ExpenseOrderByWithRelationInput[] {
  if (sortBy === "highest") return [{ amount: "desc" }, { expenseDate: "desc" }, { id: "desc" }];
  if (sortBy === "oldest") return [{ expenseDate: "asc" }, { id: "asc" }];
  return [{ expenseDate: "desc" }, { id: "desc" }];
}

export class ExpenseRepository {
  static async create(input: { id: string; projectId: string; areaId: string; supervisorId: string; category: ExpenseCategory; expenseDate: Date; amount: bigint; description: string; proofStoredFileId: string; proofStoredFileIds?: string[] }) {
    const { proofStoredFileIds, ...fields } = input;
    const ids = proofStoredFileIds ?? [input.proofStoredFileId];
    if (!ids.length || ids.length > 10 || new Set(ids).size !== ids.length || ids[0] !== input.proofStoredFileId) throw new ResponseError("VALIDATION_ERROR");
    return prisma.$transaction(async (tx) => {
      await assertExpenseWriteScope(tx, input);
      const existing = await tx.expense.findUnique({ where: { id: input.id }, select: expenseListSelect });
      if (existing) {
        const same = existing.supervisorId === input.supervisorId && existing.areaId === input.areaId &&
          existing.projectId === input.projectId && existing.category === input.category &&
          existing.expenseDate.getTime() === input.expenseDate.getTime() && existing.amount === input.amount &&
          existing.description === input.description && existing.proofStoredFileId === input.proofStoredFileId &&
          JSON.stringify(existing.proofs?.length ? existing.proofs.map(photo => photo.storedFileId) : [existing.proofStoredFileId]) === JSON.stringify(ids);
        if (!same) throw new ResponseError("CONFLICT", "ID pengeluaran sudah digunakan untuk transaksi lain.");
        return existing;
      }
      await lockUploadFiles(tx, ids);
      const files = await tx.storedFile.findMany({ where: { id: { in: ids }, status: StoredFileStatus.READY,
        purpose: StoragePurpose.EXPENSE_PROOF, targetType: StorageTargetType.EXPENSE, targetId: input.id,
        targetQualifier: input.areaId, uploadedById: input.supervisorId }, select: { id: true } });
      if (files.length !== ids.length) return null;
      return tx.expense.create({ data: { ...fields, proofs: { create: ids.map((storedFileId, sortOrder) => ({ storedFileId, sortOrder })) } }, select: expenseListSelect });
    });
  }
  static findById(id: string) { return prisma.expense.findUnique({ where: { id }, select: expenseSelect }); }
  static findMany(where: { projectId?: string; areaId?: string; supervisorId?: string; dateFrom?: Date; dateTo?: Date; category?: ExpenseCategory; managerId?: string; sortBy?: "newest" | "oldest" | "highest" }, skip: number, take: number) {
    const filter = {
      category: where.category, projectId: where.projectId, areaId: where.areaId, supervisorId: where.supervisorId,
      expenseDate: where.dateFrom || where.dateTo ? { gte: where.dateFrom, lte: where.dateTo } : undefined,
      area: where.managerId ? { siteManagerAssignments: { some: { siteManagerId: where.managerId } } } : undefined,
    };
    return Promise.all([
      prisma.expense.findMany({ where: filter, select: expenseListSelect, skip, take, orderBy: resolveFindManyOrder(where.sortBy) }),
      prisma.expense.count({ where: filter }),
    ]);
  }
  static async periodSummary(input: { projectId: string; start: Date; end: Date; areaId?: string; category?: ExpenseCategory }) {
    const where = { projectId: input.projectId, areaId: input.areaId, category: input.category, expenseDate: { gte: input.start, lte: input.end } };
    const rows = await prisma.expense.groupBy({ by: ["category"], where, _sum: { amount: true }, _count: { _all: true } });
    const categories = rows
      .filter((row) => row._count._all > 0)
      .map((row) => ({ category: row.category, amount: (row._sum.amount ?? 0n).toString(), count: row._count._all }))
      .sort((a, b) => {
        const diff = BigInt(b.amount) - BigInt(a.amount);
        return diff > 0n ? 1 : diff < 0n ? -1 : a.category.localeCompare(b.category);
      });
    const totalAmount = categories.reduce((sum, item) => sum + BigInt(item.amount), 0n);
    const totalTransactions = categories.reduce((sum, item) => sum + item.count, 0);
    return { totalAmount: totalAmount.toString(), totalTransactions, categories };
  }
  static async findOfficeExportSnapshot(input: { projectId: string; dateFrom: Date; dateTo: Date; areaId?: string; category?: ExpenseCategory }) {
    const project = await prisma.project.findFirst({
      where: { id: input.projectId, deletedAt: null },
      select: {
        id: true, code: true, name: true,
        areas: { where: { deletedAt: null }, select: { id: true, code: true, name: true }, orderBy: { code: "asc" } },
      },
    });
    if (!project) return null;
    const records = await prisma.expense.findMany({
      where: { projectId: input.projectId, areaId: input.areaId, category: input.category, expenseDate: { gte: input.dateFrom, lte: input.dateTo } },
      select: {
        id: true, expenseDate: true, category: true, description: true, amount: true,
        project: { select: { code: true, name: true } },
        area: { select: { id: true, code: true, name: true } },
        supervisor: { select: { name: true } },
        proofs: { select: { storedFileId: true } },
      },
      orderBy: [{ expenseDate: "asc" }, { id: "asc" }],
      take: 5001,
    });
    const rows: SharedExpenseExportRow[] = records.map((row) => ({
      id: row.id, expenseDate: row.expenseDate, projectCode: row.project.code, projectName: row.project.name,
      areaId: row.area.id, areaCode: row.area.code, areaName: row.area.name, supervisorName: row.supervisor.name,
      category: row.category, description: row.description, amount: row.amount, proofPhotoCount: BigInt(row.proofs?.length || 1),
    }));
    return { project, rows };
  }
  static async weeklySummary(projectId: string, supervisorId: string | undefined, managerId: string | undefined, start: Date, end: Date, areaId?: string) {
    const where = { projectId, areaId, supervisorId, expenseDate: { gte: start, lte: end }, area: managerId ? { siteManagerAssignments: { some: { siteManagerId: managerId } } } : undefined };
    const rows = await prisma.expense.groupBy({ by: ["category"], where, _sum: { amount: true }, _count: { _all: true } });
    const totals = Object.values(ExpenseCategory).map((category) => {
      const row = rows.find((item) => item.category === category);
      return { category, amount: (row?._sum.amount ?? 0n).toString(), count: row?._count._all ?? 0 };
    });
    const total = totals.reduce((sum, item) => sum + BigInt(item.amount), 0n);
    return { projectId, weekStart: start.toISOString().slice(0, 10), weekEnd: end.toISOString().slice(0, 10), totalAmount: total.toString(), categories: totals };
  }
  static async weeklySummaryForSiteManager(managerId: string, projectId: string, start: Date, end: Date, areaId?: string) {
    const rows = await prisma.$queryRaw<{ category: ExpenseCategory; amount: bigint; count: bigint }[]>(Prisma.sql`
      SELECT e.category, SUM(e.amount)::bigint AS amount, COUNT(*)::bigint AS count
      FROM expenses e
      WHERE e.project_id = ${projectId} AND (${areaId ?? null}::text IS NULL OR e.area_id = ${areaId ?? null}) AND e.expense_date >= ${start} AND e.expense_date <= ${end}
        AND EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id = e.area_id AND sma.site_manager_id = ${managerId} AND sma.start_date <= e.expense_date AND (sma.end_date IS NULL OR sma.end_date >= e.expense_date))
      GROUP BY e.category
    `);
    const categories = Object.values(ExpenseCategory).map((category) => {
      const row = rows.find((item) => item.category === category);
      return { category, amount: (row?.amount ?? 0n).toString(), count: Number(row?.count ?? 0n) };
    });
    return { projectId, weekStart: start.toISOString().slice(0, 10), weekEnd: end.toISOString().slice(0, 10), totalAmount: categories.reduce((total, item) => total + BigInt(item.amount), 0n).toString(), categories };
  }
  static async findManyForSiteManager(input: { sortBy?: "newest" | "oldest" | "highest"; managerId: string; projectId?: string; areaId?: string; dateFrom?: Date; dateTo?: Date; category?: ExpenseCategory }, skip: number, take: number) {
    const conditions = [Prisma.sql`e.supervisor_id IS NOT NULL`, Prisma.sql`EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id = e.area_id AND sma.site_manager_id = ${input.managerId} AND sma.start_date <= e.expense_date AND (sma.end_date IS NULL OR sma.end_date >= e.expense_date))`];
    if (input.category) conditions.push(Prisma.sql`e.category::text = ${input.category}`);
    conditions.push(Prisma.sql`EXISTS (SELECT 1 FROM areas a JOIN projects p ON p.id=a.project_id WHERE a.id=e.area_id AND a.deleted_at IS NULL AND p.deleted_at IS NULL)`);
    if (input.projectId) conditions.push(Prisma.sql`e.project_id = ${input.projectId}`);
    if (input.areaId) conditions.push(Prisma.sql`e.area_id = ${input.areaId}`);
    if (input.dateFrom) conditions.push(Prisma.sql`e.expense_date >= ${input.dateFrom}`);
    if (input.dateTo) conditions.push(Prisma.sql`e.expense_date <= ${input.dateTo}`);
    const where = Prisma.join(conditions, " AND ");
    const order = input.sortBy === "highest" ? Prisma.sql`e.amount DESC, e.expense_date DESC, e.id DESC`
      : input.sortBy === "oldest" ? Prisma.sql`e.expense_date ASC, e.id ASC` : Prisma.sql`e.expense_date DESC, e.id DESC`;
    const [ids, countRows] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT e.id FROM expenses e WHERE ${where} ORDER BY ${order} OFFSET ${skip} LIMIT ${take}`),
      prisma.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*)::bigint AS total FROM expenses e WHERE ${where}`),
    ]);
    if (!ids.length) return [[], Number(countRows[0]?.total ?? 0)] as const;
    const records = await prisma.expense.findMany({ where: { id: { in: ids.map((item) => item.id) } }, select: expenseListSelect });
    const byId = new Map(records.map((item) => [item.id, item]));
    return [ids.map((item) => byId.get(item.id)!).filter(Boolean), Number(countRows[0]?.total ?? 0)] as const;
  }
}
