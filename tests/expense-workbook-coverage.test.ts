import { describe, expect, it } from "vitest";
import {
  CATEGORIES,
  excelAmount,
  type SharedExpenseExportRow,
  type WorkbookContext,
  workbookData,
} from "../src/shared/finance/export/xlsx-data.js";
import { cell, dateSerial, row, sheetXml, xml } from "../src/shared/finance/export/xlsx-cell.js";
import { dashboardSheet } from "../src/shared/finance/export/xlsx-dashboard.js";
import { transactionSheet } from "../src/shared/finance/export/xlsx-transactions.js";
import { updateExpenseChart } from "../src/shared/finance/export/xlsx-chart.js";
import { buildExpenseWorkbook } from "../src/shared/finance/export/expense-workbook.js";
import { readXlsxZip } from "../src/shared/finance/export/xlsx-zip.js";

const context: WorkbookContext = {
  projectCode: "VLA01", projectName: "Villa Canggu", managerName: "Rani",
  weekStart: "2026-12-01", weekEnd: "2026-12-03", generatedDate: "2026-12-02",
  areas: [{ id: "a1", code: "A01", name: "Struktur" }, { id: "a2", code: "A02", name: "Finishing" }],
};

function expense(overrides: Partial<SharedExpenseExportRow> = {}): SharedExpenseExportRow {
  return {
    id: "expense-1", expenseDate: new Date("2026-12-01T04:00:00.000Z"), projectCode: "VLA01",
    projectName: "Villa Canggu", areaId: "a1", areaCode: "A01", areaName: "Struktur",
    supervisorName: "Rani", category: "MATERIAL_SUPPLIES", description: "Semen", amount: 150_000n,
    proofPhotoCount: 2n, ...overrides,
  };
}

describe("expense workbook pure coverage", () => {
  it("guards Excel precision at both limits", () => {
    expect(excelAmount(999_999_999_999_999n)).toBe(999_999_999_999_999);
    expect(excelAmount(-999_999_999_999_999n)).toBe(-999_999_999_999_999);
    expect(() => excelAmount(1_000_000_000_000_000n))
      .toThrow(expect.objectContaining({ code: "EXPENSE_EXPORT_PRECISION" }));
    expect(() => excelAmount(-1_000_000_000_000_000n))
      .toThrow(expect.objectContaining({ code: "EXPENSE_EXPORT_PRECISION" }));
  });

  it("aggregates unique areas, category totals, photos, and active daily rows", () => {
    const rows = [
      expense(),
      expense({ id: "expense-2", expenseDate: new Date("2026-12-02T04:00:00.000Z"),
        category: "MEAL", description: "Makan", amount: 50_000n, proofPhotoCount: 1 }),
    ];
    const data = workbookData(rows, context);

    expect(data.total).toBe(200_000);
    expect(data.areas).toEqual([
      { id: "a1", code: "A01", name: "Struktur", amount: 200_000, count: 2, photos: 3, supervisor: "Rani" },
      { id: "a2", code: "A02", name: "Finishing", amount: 0, count: 0, photos: 0, supervisor: "—" },
    ]);
    expect(data.categories.map((item) => [item.key, item.count])).toEqual(
      CATEGORIES.map((item) => [item.key, item.key === "MATERIAL_SUPPLIES" || item.key === "MEAL" ? 1 : 0]),
    );
    expect(data.days).toEqual([
      { date: "2026-12-01", amount: 150_000, count: 1, photos: 2 },
      { date: "2026-12-02", amount: 50_000, count: 1, photos: 1 },
    ]);
  });

  it("respects area filter and returns a fallback date when export precedes the week", () => {
    const filtered = workbookData([], { ...context, areaId: "a2" });
    expect(filtered.areas.map((area) => area.id)).toEqual(["a2"]);

    const fallback = workbookData([], {
      ...context, weekStart: "2026-12-04", weekEnd: "2026-12-07", generatedDate: "2026-12-03",
    });
    expect(fallback.days).toEqual([{ date: "2026-12-04", amount: 0, count: 0, photos: 0 }]);
  });

  it("escapes XML, writes formula and literal cells, and builds sheet parts", () => {
    expect(xml("A&B<\"'\u0001🙂")).toBe("A&amp;B&lt;&quot;&apos;🙂");
    expect(cell("B2", "text")).toContain('t="inlineStr"');
    expect(cell("B3", 42)).toContain("<v>42</v>");
    expect(cell("B4", "text", 7, "A1&1")).toContain("<f>A1&amp;1</f>");
    expect(cell("B5", 42, 7, "SUM(A1:A2)")).toContain("<v>42</v>");
    expect(row(8, ["<c/>"])).toContain('ht="28"');
    expect(dateSerial("2026-12-01T11:00:00.000Z")).toBe(46357);
    expect(sheetXml("<worksheet><dimension ref=\"A1\"/><sheetData></sheetData></worksheet>", ["<row/>"] , 8, [], ""))
      .toContain("<dimension ref=\"B2:K8\"/>");
    expect(sheetXml("<worksheet><sheetData/></worksheet>", [], 1, ["B2:C2"], "<autoFilter/>")).toContain("<mergeCells count=\"1\">");
  });

  it("builds dashboard and transaction sheets for empty and populated exports", () => {
    const emptyDashboard = dashboardSheet("<worksheet><dimension ref=\"A1\"/><sheetData/></worksheet>", [], { ...context, areas: [] });
    expect(emptyDashboard.xml).toContain("Tidak ada area");
    expect(emptyDashboard.data.days).toHaveLength(2);

    const row = expense({ category: "OTHER", proofPhotoCount: 1 });
    const dashboard = dashboardSheet("<worksheet><sheetData/></worksheet>", [row], context);
    expect(dashboard.xml).toContain("TOTAL PENGELUARAN");
    expect(dashboard.xml).toContain("SUM(TblTransaksi[Nominal (Rp)])");
    expect(dashboard.xml).toContain("TOTAL KATEGORI");

    const transaction = transactionSheet("<worksheet><dimension ref=\"B2:K31\"/><sheetData/></worksheet>", [row], context);
    expect(transaction.last).toBe(8);
    expect(transaction.xml).toContain("DATA TRANSAKSI");
    expect(transaction.xml).toContain("Lainnya");
    expect(transaction.xml).toContain("SM_AREAS");
  });

  it("updates chart caches and leaves templates without chart tags intact", () => {
    const template = "<chart><cat></cat><val></val><tx><strRef></strRef></tx></chart>";
    const updated = updateExpenseChart(template, 11, 12, "F", ["A&B"], [150_000], "F10");
    expect(updated).toContain("A&amp;B");
    expect(updated).toContain("$F$11:$F$12");
    expect(updated).toContain("'Dashboard &amp; Rekap'!F10");
    expect(updateExpenseChart("<chart/>", 1, 1, "F", [], [], "F1")).toBe("<chart/>");
  });

  it("creates a valid workbook zip with both populated sheets", () => {
    const buffer = buildExpenseWorkbook([expense()], context);
    expect(buffer.subarray(0, 2).toString()).toBe("PK");
    const entries = readXlsxZip(buffer);
    expect(entries.get("xl/worksheets/sheet1.xml")?.toString()).toContain("DASHBOARD &amp; REKAP");
    expect(entries.get("xl/worksheets/sheet2.xml")?.toString()).toContain("DATA TRANSAKSI");
    expect(entries.get("xl/workbook.xml")?.toString()).toContain("SM_CATEGORIES");
  });
});
