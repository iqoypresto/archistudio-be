import { ExpenseCategory, Prisma, StoragePurpose, StorageTargetType, StoredFileStatus } from "@prisma/client";
import { prisma } from "../../configs/prisma-client.config.js";

const expenseSelect = {
  id: true, projectId: true, areaId: true, supervisorId: true, category: true,
  expenseDate: true, amount: true, description: true, proofStoredFileId: true,
  revisionNo: true, createdAt: true, updatedAt: true,
  project: { select: { id: true, code: true, name: true } },
  area: { select: { id: true, code: true, name: true, siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } } } },
  supervisor: { select: { id: true, name: true } },
  revisionRequests: { where: { status: "OPEN" as const }, take: 1, select: { id: true, reason: true, createdAt: true } },
};

export class ExpenseRepository {
  static findProject(id: string) { return prisma.project.findFirst({ where: { id, deletedAt: null, archivedAt: null, status: "BERJALAN" }, select: { id: true } }); }
  static findAssignment(areaId: string, supervisorId: string, date: Date) {
    return prisma.areaAssignment.findFirst({ where: { areaId, supervisorId, startDate: { lte: date }, OR: [{ endDate: null }, { endDate: { gte: date } }], area: { deletedAt: null, project: { deletedAt: null, archivedAt: null } } }, select: { id: true, area: { select: { projectId: true } } } });
  }
  static async create(input: { id: string; projectId: string; areaId: string; supervisorId: string; category: ExpenseCategory; expenseDate: Date; amount: bigint; description: string; proofStoredFileId: string }) {
    return prisma.$transaction(async (tx) => {
      const file = await tx.storedFile.findFirst({ where: { id: input.proofStoredFileId, status: StoredFileStatus.READY, purpose: StoragePurpose.EXPENSE_PROOF, targetType: StorageTargetType.EXPENSE, targetId: input.id, targetQualifier: input.areaId, uploadedById: input.supervisorId }, select: { id: true } });
      if (!file) return null;
      return tx.expense.create({ data: input, select: expenseSelect });
    });
  }
  static findById(id: string) { return prisma.expense.findUnique({ where: { id }, select: { ...expenseSelect, revisions: { orderBy: { revisionNo: "desc" }, take: 10, select: { revisionNo: true, editedBy: { select: { id: true, name: true, role: true } }, createdAt: true } } } }); }
  static findMany(where: { projectId?: string; areaId?: string; supervisorId?: string; dateFrom?: Date; dateTo?: Date; managerId?: string }, skip: number, take: number) {
    const filter = {
      projectId: where.projectId, areaId: where.areaId, supervisorId: where.supervisorId,
      expenseDate: where.dateFrom || where.dateTo ? { gte: where.dateFrom, lte: where.dateTo } : undefined,
      area: where.managerId ? { siteManagerAssignments: { some: { siteManagerId: where.managerId } } } : undefined,
    };
    return Promise.all([prisma.expense.findMany({ where: filter, select: expenseSelect, skip, take, orderBy: [{ expenseDate: "desc" }, { id: "desc" }] }), prisma.expense.count({ where: filter })]);
  }
  static async weeklySummary(projectId: string, supervisorId: string | undefined, managerId: string | undefined, start: Date, end: Date) {
    const where = { projectId, supervisorId, expenseDate: { gte: start, lte: end }, area: managerId ? { siteManagerAssignments: { some: { siteManagerId: managerId } } } : undefined };
    const rows = await prisma.expense.groupBy({ by: ["category"], where, _sum: { amount: true }, _count: { _all: true } });
    const totals = Object.values(ExpenseCategory).map((category) => {
      const row = rows.find((item) => item.category === category);
      return { category, amount: (row?._sum.amount ?? 0n).toString(), count: row?._count._all ?? 0 };
    });
    const total = totals.reduce((sum, item) => sum + BigInt(item.amount), 0n);
    return { projectId, weekStart: start.toISOString().slice(0, 10), weekEnd: end.toISOString().slice(0, 10), totalAmount: total.toString(), categories: totals };
  }
  static async weeklySummaryForSiteManager(managerId: string, projectId: string, start: Date, end: Date) {
    const rows = await prisma.$queryRaw<{ category: ExpenseCategory; amount: bigint; count: bigint }[]>(Prisma.sql`
      SELECT e.category, SUM(e.amount)::bigint AS amount, COUNT(*)::bigint AS count
      FROM expenses e
      WHERE e.project_id = ${projectId} AND e.expense_date >= ${start} AND e.expense_date <= ${end}
        AND EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id = e.area_id AND sma.site_manager_id = ${managerId} AND sma.start_date <= e.expense_date AND (sma.end_date IS NULL OR sma.end_date >= e.expense_date))
      GROUP BY e.category
    `);
    const categories = Object.values(ExpenseCategory).map((category) => {
      const row = rows.find((item) => item.category === category);
      return { category, amount: (row?.amount ?? 0n).toString(), count: Number(row?.count ?? 0n) };
    });
    return { projectId, weekStart: start.toISOString().slice(0, 10), weekEnd: end.toISOString().slice(0, 10), totalAmount: categories.reduce((total, item) => total + BigInt(item.amount), 0n).toString(), categories };
  }
  static requestRevision(expenseId: string, requestedById: string, reason: string) {
    return prisma.expenseRevisionRequest.create({ data: { expenseId, requestedById, reason }, select: { id: true, expenseId: true, reason: true, createdAt: true } });
  }
  static revise(input: { expenseId: string; editedById: string; category: ExpenseCategory; expenseDate: Date; amount: bigint; description: string; proofStoredFileId: string; changeSummary: string }) {
    return prisma.$transaction(async (tx) => {
      const current = await tx.expense.findUnique({ where: { id: input.expenseId }, select: { revisionNo: true } });
      if (!current) return null;
      const nextRevision = current.revisionNo + 1;
      const snapshot = await tx.expense.findUnique({ where: { id: input.expenseId }, select: { category: true, expenseDate: true, amount: true, description: true, proofStoredFileId: true, revisionNo: true } });
      const proof = await tx.storedFile.findFirst({ where: { id: input.proofStoredFileId, status: StoredFileStatus.READY, purpose: StoragePurpose.EXPENSE_PROOF, targetType: StorageTargetType.EXPENSE, targetId: input.expenseId, targetQualifier: (await tx.expense.findUnique({ where: { id: input.expenseId }, select: { areaId: true } }))?.areaId, uploadedById: input.editedById }, select: { id: true } });
      if (!proof) return null;
      await tx.expenseRevision.create({ data: { expenseId: input.expenseId, revisionNo: nextRevision, editedById: input.editedById, snapshotJson: { ...snapshot, amount: snapshot?.amount.toString(), changeSummary: input.changeSummary } } });
      const result = await tx.expense.update({ where: { id: input.expenseId }, data: { category: input.category, expenseDate: input.expenseDate, amount: input.amount, description: input.description, proofStoredFileId: input.proofStoredFileId, revisionNo: nextRevision } });
      await tx.expenseRevisionRequest.updateMany({ where: { expenseId: input.expenseId, status: "OPEN" }, data: { status: "COMPLETED", resolvedAt: new Date() } });
      return result;
    });
  }

  static async findManyForSiteManager(input: { managerId: string; projectId?: string; areaId?: string; dateFrom?: Date; dateTo?: Date }, skip: number, take: number) {
    const conditions = [Prisma.sql`e.supervisor_id IS NOT NULL`, Prisma.sql`EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id = e.area_id AND sma.site_manager_id = ${input.managerId} AND sma.start_date <= e.expense_date AND (sma.end_date IS NULL OR sma.end_date >= e.expense_date))`];
    if (input.projectId) conditions.push(Prisma.sql`e.project_id = ${input.projectId}`);
    if (input.areaId) conditions.push(Prisma.sql`e.area_id = ${input.areaId}`);
    if (input.dateFrom) conditions.push(Prisma.sql`e.expense_date >= ${input.dateFrom}`);
    if (input.dateTo) conditions.push(Prisma.sql`e.expense_date <= ${input.dateTo}`);
    const where = Prisma.join(conditions, " AND ");
    const [ids, countRows] = await Promise.all([
      prisma.$queryRaw<{ id: string }[]>(Prisma.sql`SELECT e.id FROM expenses e WHERE ${where} ORDER BY e.expense_date DESC, e.id DESC OFFSET ${skip} LIMIT ${take}`),
      prisma.$queryRaw<{ total: bigint }[]>(Prisma.sql`SELECT COUNT(*)::bigint AS total FROM expenses e WHERE ${where}`),
    ]);
    if (!ids.length) return [[], Number(countRows[0]?.total ?? 0)] as const;
    const records = await prisma.expense.findMany({ where: { id: { in: ids.map((item) => item.id) } }, select: expenseSelect });
    const byId = new Map(records.map((item) => [item.id, item]));
    return [ids.map((item) => byId.get(item.id)!).filter(Boolean), Number(countRows[0]?.total ?? 0)] as const;
  }
}
