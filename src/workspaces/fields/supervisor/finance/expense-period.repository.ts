import { prisma } from "../../../../core/config/prisma.client.js";

export class ExpensePeriodRepository {
  static async firstDate(supervisorId: string, projectId: string, areaId: string) {
    const where = { supervisorId, projectId, areaId };
    const [expense, assignment] = await Promise.all([
      prisma.expense.aggregate({ where, _min: { expenseDate: true } }),
      prisma.areaAssignment.aggregate({ where: { supervisorId, areaId, area: { projectId } }, _min: { startDate: true } }),
    ]);
    return [expense._min.expenseDate, assignment._min.startDate].filter((date): date is Date => date !== null).sort((a, b) => a.getTime() - b.getTime())[0] ?? null;
  }
  static totals(supervisorId: string, projectId: string, areaId: string, start: Date, end: Date) {
    return prisma.expense.groupBy({ by: ["expenseDate"], where: { supervisorId, projectId, areaId, expenseDate: { gte: start, lte: end } }, _sum: { amount: true } });
  }
}
