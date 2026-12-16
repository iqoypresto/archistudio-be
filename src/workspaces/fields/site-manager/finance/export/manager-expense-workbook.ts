import type { ManagerExpenseRow } from "../manager-expense.repository.js";
import {
  buildExpenseWorkbook,
  type SharedExpenseExportRow,
  type WorkbookContext,
} from "../../../../../shared/finance/export/expense-workbook.js";

export type { SharedExpenseExportRow, WorkbookContext };

export function buildManagerExpenseWorkbook(rows: ManagerExpenseRow[], context: WorkbookContext): Buffer {
  return buildExpenseWorkbook(rows, context);
}
