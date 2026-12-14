import { ExpenseCategory } from "@prisma/client";
import type { FinanceAggregateRow, FinanceAreaContext } from "./manager-expense.repository.js";

export function summarizeManagerExpenses(rows: FinanceAggregateRow[], context: FinanceAreaContext[]) {
  const total = rows.reduce((sum, row) => sum + row.amount, 0n);
  const categories = Object.values(ExpenseCategory).map(category => {
    const matching = rows.filter(row => row.category === category);
    const amount = matching.reduce((sum, row) => sum + row.amount, 0n);
    return { category, amount: amount.toString(), count: matching.reduce((sum, row) => sum + Number(row.count), 0),
      percentage: total ? Number(amount * 10000n / total) / 100 : 0 };
  });
  const areaBreakdown = context.map(area => {
    const matching = rows.filter(row => row.areaId === area.id);
    const amount = matching.reduce((sum, row) => sum + row.amount, 0n);
    const supervisors = [...new Map(matching.flatMap(row => row.supervisors ?? []).map(spv => [spv.id, spv])).values()]
      .sort((a, b) => a.name.localeCompare(b.name));
    return { areaId: area.id, code: area.code, name: area.name, amount: amount.toString(), supervisors,
      transactionCount: matching.reduce((sum, row) => sum + Number(row.count), 0),
      proofPhotoCount: matching.reduce((sum, row) => sum + Number(row.photos), 0),
      percentage: total ? Number(amount * 10000n / total) / 100 : 0 };
  }).sort((a, b) => BigInt(a.amount) === BigInt(b.amount) ? a.code.localeCompare(b.code) : BigInt(a.amount) > BigInt(b.amount) ? -1 : 1);
  return { totalAmount: total.toString(), categories, areaBreakdown,
    transactionCount: categories.reduce((sum, item) => sum + item.count, 0),
    proofPhotoCount: rows.reduce((sum, row) => sum + Number(row.photos), 0) };
}
