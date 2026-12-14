import { ExpenseCategory, Prisma } from "@prisma/client";
import { prisma } from "../../../../core/config/prisma.client.js";
export interface ExpenseScope {
  managerId: string; projectId?: string; areaId?: string; category?: ExpenseCategory; dateFrom?: Date; dateTo?: Date;
}
export interface FinanceAreaContext { id: string; code: string; name: string; projectId: string; projectCode: string; projectName: string }
export interface FinanceAggregateRow { areaId: string; areaCode: string; areaName: string; category: ExpenseCategory; amount: bigint; count: bigint; photos: bigint; supervisors: { id: string; name: string }[] }
export interface ManagerExpenseRow {
  id: string; expenseDate: Date; projectId: string; projectCode: string; projectName: string;
  areaId: string; areaCode: string; areaName: string; supervisorId: string; supervisorName: string;
  category: ExpenseCategory; description: string; amount: bigint; proofPhotoCount: bigint;
}
export function expenseScope(input: ExpenseScope) {
  const parts = [Prisma.sql`EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id=e.area_id
    AND sma.site_manager_id=${input.managerId} AND sma.start_date<=e.expense_date
    AND (sma.end_date IS NULL OR sma.end_date>=e.expense_date))`, Prisma.sql`a.deleted_at IS NULL AND p.deleted_at IS NULL`];
  if (input.projectId) parts.push(Prisma.sql`e.project_id=${input.projectId}`);
  if (input.areaId) parts.push(Prisma.sql`e.area_id=${input.areaId}`);
  if (input.category) parts.push(Prisma.sql`e.category::text=${input.category}`);
  if (input.dateFrom) parts.push(Prisma.sql`e.expense_date>=${input.dateFrom}`);
  if (input.dateTo) parts.push(Prisma.sql`e.expense_date<=${input.dateTo}`);
  return Prisma.join(parts, " AND ");
}
const proofCount = Prisma.sql`GREATEST(1,(SELECT COUNT(*) FROM expense_proofs ep WHERE ep.expense_id=e.id))`;
export class ManagerExpenseRepository {
  static snapshot(input: ExpenseScope) {
    return prisma.$queryRaw<ManagerExpenseRow[]>(Prisma.sql`SELECT e.id,e.expense_date AS "expenseDate",
      p.id AS "projectId",p.code AS "projectCode",p.name AS "projectName",a.id AS "areaId",a.code AS "areaCode",a.name AS "areaName",
      u.id AS "supervisorId",u.name AS "supervisorName",e.category,e.description,e.amount,${proofCount}::bigint AS "proofPhotoCount"
      FROM expenses e JOIN projects p ON p.id=e.project_id JOIN areas a ON a.id=e.area_id JOIN users u ON u.id=e.supervisor_id
      WHERE ${expenseScope(input)} ORDER BY e.expense_date,e.id LIMIT 5001`);
  }
  static aggregate(input: ExpenseScope) {
    return prisma.$queryRaw<FinanceAggregateRow[]>(Prisma.sql`
      SELECT a.id AS "areaId",a.code AS "areaCode",a.name AS "areaName",e.category,SUM(e.amount)::bigint AS amount,
      COUNT(*)::bigint AS count,SUM(${proofCount})::bigint AS photos,
      jsonb_agg(DISTINCT jsonb_build_object('id', u.id, 'name', u.name)) AS supervisors
      FROM expenses e JOIN areas a ON a.id=e.area_id JOIN projects p ON p.id=e.project_id JOIN users u ON u.id=e.supervisor_id
      WHERE ${expenseScope(input)} GROUP BY a.id,a.code,a.name,e.category ORDER BY a.code,a.id,e.category`);
  }
  static context(managerId: string, from: Date, to?: Date) {
    const end = to ?? from;
    const history = expenseScope({ managerId, dateFrom: to ? from : undefined, dateTo: to });
    return prisma.$queryRaw<FinanceAreaContext[]>(Prisma.sql`
      SELECT a.id,a.code,a.name,p.id AS "projectId",p.code AS "projectCode",p.name AS "projectName"
      FROM areas a JOIN projects p ON p.id=a.project_id WHERE a.deleted_at IS NULL AND p.deleted_at IS NULL AND (
        EXISTS (SELECT 1 FROM site_manager_assignments sma WHERE sma.area_id=a.id AND sma.site_manager_id=${managerId}
          AND sma.start_date<=${end} AND (sma.end_date IS NULL OR sma.end_date>=${from})) OR
        EXISTS (SELECT 1 FROM expenses e WHERE e.area_id=a.id AND ${history})) ORDER BY p.name,p.id,a.code,a.id`);
  }
}
