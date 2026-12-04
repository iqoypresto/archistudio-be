import { ExpenseCategory, Prisma } from "@prisma/client";

export interface ExpenseFindManyFilter {
  projectId?: string;
  areaId?: string;
  supervisorId?: string;
  category?: ExpenseCategory;
  search?: string;
  dateFrom?: Date;
  dateTo?: Date;
  managerId?: string;
}

export interface SiteManagerExpenseFilter {
  managerId: string;
  projectId?: string;
  areaId?: string;
  category?: ExpenseCategory;
  search?: string;
  dateFrom?: Date;
  dateTo?: Date;
}

const EXPENSE_CATEGORY_SQL: Record<ExpenseCategory, Prisma.Sql> = {
  [ExpenseCategory.MEAL]: Prisma.sql`e.category = 'MEAL'`,
  [ExpenseCategory.TRANSPORT_FUEL]: Prisma.sql`e.category = 'TRANSPORT_FUEL'`,
  [ExpenseCategory.LODGING]: Prisma.sql`e.category = 'LODGING'`,
  [ExpenseCategory.MATERIAL_SUPPLIES]: Prisma.sql`e.category = 'MATERIAL_SUPPLIES'`,
  [ExpenseCategory.OTHER]: Prisma.sql`e.category = 'OTHER'`,
};

function escapeLikePattern(value: string): string {
  const escaped = value.replace(/\\/g, "\\\\").replace(/%/g, "\\%").replace(/_/g, "\\_");
  return `%${escaped}%`;
}

/** Membentuk Prisma where untuk daftar pengeluaran Office & Supervisor (CR-01). */
export function buildExpensePrismaWhere(where: ExpenseFindManyFilter): Prisma.ExpenseWhereInput {
  return {
    projectId: where.projectId,
    areaId: where.areaId,
    supervisorId: where.supervisorId,
    category: where.category,
    expenseDate: where.dateFrom || where.dateTo ? { gte: where.dateFrom, lte: where.dateTo } : undefined,
    area: where.managerId ? { siteManagerAssignments: { some: { siteManagerId: where.managerId } } } : undefined,
    ...(where.search
      ? {
          OR: [
            { description: { contains: where.search, mode: "insensitive" } },
            { supervisor: { name: { contains: where.search, mode: "insensitive" } } },
            { area: { name: { contains: where.search, mode: "insensitive" } } },
            { area: { code: { contains: where.search, mode: "insensitive" } } },
            { project: { name: { contains: where.search, mode: "insensitive" } } },
            { project: { code: { contains: where.search, mode: "insensitive" } } },
          ],
        }
      : {}),
  };
}

/** Membentuk klausa WHERE SQL terparameterisasi untuk daftar pengeluaran Site Manager (CR-01). */
export function buildSiteManagerExpenseWhereSql(input: SiteManagerExpenseFilter): Prisma.Sql {
  const conditions: Prisma.Sql[] = [
    Prisma.sql`e.supervisor_id IS NOT NULL`,
    Prisma.sql`EXISTS (
      SELECT 1 FROM site_manager_assignments sma
      WHERE sma.area_id = e.area_id
        AND sma.site_manager_id = ${input.managerId}
        AND sma.start_date <= e.expense_date
        AND (sma.end_date IS NULL OR sma.end_date >= e.expense_date)
    )`,
  ];

  if (input.projectId) conditions.push(Prisma.sql`e.project_id = ${input.projectId}`);
  if (input.areaId) conditions.push(Prisma.sql`e.area_id = ${input.areaId}`);
  if (input.category) conditions.push(EXPENSE_CATEGORY_SQL[input.category]);
  if (input.dateFrom) conditions.push(Prisma.sql`e.expense_date >= ${input.dateFrom}`);
  if (input.dateTo) conditions.push(Prisma.sql`e.expense_date <= ${input.dateTo}`);
  if (input.search) {
    const pattern = escapeLikePattern(input.search);
    conditions.push(Prisma.sql`(
      e.description ILIKE ${pattern} ESCAPE '\\'
      OR u.name ILIKE ${pattern} ESCAPE '\\'
      OR a.name ILIKE ${pattern} ESCAPE '\\'
      OR a.code ILIKE ${pattern} ESCAPE '\\'
      OR p.name ILIKE ${pattern} ESCAPE '\\'
      OR p.code ILIKE ${pattern} ESCAPE '\\'
    )`);
  }

  return Prisma.join(conditions, " AND ");
}
