import { ExpenseCategory } from "@prisma/client";
import { ResponseError } from "../../../core/errors/response-error.util.js";

export interface SharedExpenseExportRow {
  id: string;
  expenseDate: Date;
  projectCode: string;
  projectName: string;
  areaId: string;
  areaCode: string;
  areaName: string;
  supervisorName: string;
  category: ExpenseCategory;
  description: string;
  amount: bigint;
  proofPhotoCount: bigint | number;
}

export const CATEGORIES: { key: ExpenseCategory; label: string }[] = [
  { key: "MATERIAL_SUPPLIES", label: "Material / perlengkapan" },
  { key: "LODGING", label: "Penginapan / kos" },
  { key: "MEAL", label: "Makan / minum" },
  { key: "TRANSPORT_FUEL", label: "Transportasi / bensin" },
  { key: "OTHER", label: "Lainnya" },
];

export interface WorkbookContext {
  projectCode: string;
  projectName: string;
  managerName: string;
  weekStart: string;
  weekEnd: string;
  generatedDate: string;
  areaId?: string;
  category?: ExpenseCategory;
  areas: { id: string; code: string; name: string }[];
  reportTitle?: string;
  actorLabel?: string;
  docTitle?: string;
}

export function excelAmount(value: bigint): number {
  if (value > 999999999999999n || value < -999999999999999n) {
    throw new ResponseError("EXPENSE_EXPORT_PRECISION");
  }
  return Number(value);
}

function buildDailySeries(
  transactions: SharedExpenseExportRow[],
  context: WorkbookContext,
  sum: (items: SharedExpenseExportRow[]) => number,
  photos: (items: SharedExpenseExportRow[]) => number,
) {
  const days: { date: string; amount: number; count: number; photos: number }[] = [];
  for (let d = context.weekStart; d <= context.weekEnd && d <= context.generatedDate; ) {
    const rows = transactions.filter((t) => t.expenseDate.toISOString().slice(0, 10) === d);
    days.push({ date: d, amount: sum(rows), count: rows.length, photos: photos(rows) });
    d = new Date(Date.parse(d + "T00:00:00Z") + 86400000).toISOString().slice(0, 10);
  }
  if (!days.length) {
    const rows = transactions.filter((t) => t.expenseDate.toISOString().slice(0, 10) === context.weekStart);
    days.push({ date: context.weekStart, amount: sum(rows), count: rows.length, photos: photos(rows) });
  }
  return days;
}

export function workbookData(transactions: SharedExpenseExportRow[], context: WorkbookContext) {
  const total = excelAmount(transactions.reduce((acc, r) => acc + r.amount, 0n));
  const sum = (items: SharedExpenseExportRow[]) => excelAmount(items.reduce((acc, r) => acc + r.amount, 0n));
  const photos = (items: SharedExpenseExportRow[]) => items.reduce((acc, r) => acc + Number(r.proofPhotoCount), 0);
  const master = [
    ...new Map(
      [...context.areas, ...transactions.map((r) => ({ id: r.areaId, code: r.areaCode, name: r.areaName }))].map((a) => [
        a.id,
        a,
      ]),
    ).values(),
  ]
    .filter((a) => !context.areaId || a.id === context.areaId)
    .sort((a, b) => a.code.localeCompare(b.code));
  const areas = master.map((a) => {
    const rows = transactions.filter((t) => t.areaId === a.id);
    return {
      ...a,
      amount: sum(rows),
      count: rows.length,
      photos: photos(rows),
      supervisor: [...new Set(rows.map((r) => r.supervisorName))].join(", ") || "—",
    };
  });
  const categories = CATEGORIES.map((c) => {
    const rows = transactions.filter((t) => t.category === c.key);
    return { ...c, amount: sum(rows), count: rows.length, photos: photos(rows) };
  });
  const days = buildDailySeries(transactions, context, sum, photos);
  return { total, sum, photos, areas, categories, days };
}
