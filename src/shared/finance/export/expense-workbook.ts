import { createHash } from "node:crypto";
import asset from "./template-v1.json";
import { xml } from "./xlsx-cell.js";
import { updateExpenseChart } from "./xlsx-chart.js";
import { dashboardSheet } from "./xlsx-dashboard.js";
import type { SharedExpenseExportRow, WorkbookContext } from "./xlsx-data.js";
import { transactionSheet } from "./xlsx-transactions.js";
import { readXlsxZip, writeXlsxZip } from "./xlsx-zip.js";

export type { SharedExpenseExportRow, WorkbookContext };

export function buildExpenseWorkbook(rows: SharedExpenseExportRow[], context: WorkbookContext): Buffer {
  const source = Buffer.from(asset.base64, "base64");
  if (createHash("sha256").update(source).digest("hex") !== asset.sha256) {
    throw new Error("XLSX template integrity failure");
  }
  const entries = readXlsxZip(source);
  const get = (name: string) => {
    const part = entries.get(name);
    if (!part) throw new Error("Missing XLSX template part");
    return part.toString("utf8");
  };
  const put = (name: string, value: string) => entries.set(name, Buffer.from(value));
  const dashboard = dashboardSheet(get("xl/worksheets/sheet1.xml"), rows, context);
  const transactions = transactionSheet(get("xl/worksheets/sheet2.xml"), rows, context);
  put("xl/worksheets/sheet1.xml", dashboard.xml);
  put("xl/worksheets/sheet2.xml", transactions.xml);
  put("xl/tables/table1.xml", get("xl/tables/table1.xml").replaceAll("B7:K31", `B7:K${transactions.last}`));
  const d = dashboard.data;
  put("xl/charts/chart1.xml", updateExpenseChart(get("xl/charts/chart1.xml"), dashboard.areaFirst, dashboard.areaLast, "F", d.areas.map((a) => a.name), d.areas.map((a) => a.amount), "F10"));
  put("xl/charts/chart2.xml", updateExpenseChart(get("xl/charts/chart2.xml"), dashboard.categoryFirst, dashboard.categoryFirst + 4, "E", d.categories.map((c) => c.label), d.categories.map((c) => c.amount), `E${dashboard.categoryFirst - 1}`));
  put("xl/drawings/drawing1.xml", get("xl/drawings/drawing1.xml").replace(/<row>\d+<\/row>/g, `<row>${dashboard.visual}</row>`));
  const names = `<definedNames><definedName name="SM_AREAS">'Dashboard &amp; Rekap'!$B$11:$B$${dashboard.areaLast}</definedName><definedName name="SM_CATEGORIES">'Dashboard &amp; Rekap'!$C$${dashboard.categoryFirst}:$C$${dashboard.categoryFirst + 4}</definedName><definedName name="_xlnm.Print_Area" localSheetId="0">'Dashboard &amp; Rekap'!$B$2:$I$${dashboard.visual + 20}</definedName><definedName name="_xlnm.Print_Area" localSheetId="1">'Data Transaksi'!$B$2:$K$${transactions.last}</definedName><definedName name="_xlnm.Print_Titles" localSheetId="1">'Data Transaksi'!$7:$7</definedName></definedNames>`;
  put("xl/workbook.xml", get("xl/workbook.xml").replace("<definedNames/>", names));
  const docTitle = xml(context.docTitle ?? "Ekspor Pengeluaran Site Manager");
  put("docProps/core.xml", `<?xml version="1.0" encoding="UTF-8"?><cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/"><dc:creator>ArchiStudio</dc:creator><dc:title>${docTitle}</dc:title></cp:coreProperties>`);
  return writeXlsxZip(entries);
}
