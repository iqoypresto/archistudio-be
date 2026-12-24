import { describe, expect, it } from "vitest";
import type { ManagerExpenseRow } from "../src/workspaces/fields/site-manager/finance/manager-expense.repository.js";
import type { WorkbookContext } from "../src/workspaces/fields/site-manager/finance/export/xlsx-data.js";
import { CATEGORIES, excelAmount, workbookData } from "../src/workspaces/fields/site-manager/finance/export/xlsx-data.js";
import { cell, dateSerial, row, sheetXml, xml } from "../src/workspaces/fields/site-manager/finance/export/xlsx-cell.js";
import { updateExpenseChart } from "../src/workspaces/fields/site-manager/finance/export/xlsx-chart.js";
import { dashboardSheet } from "../src/workspaces/fields/site-manager/finance/export/xlsx-dashboard.js";
import { transactionSheet } from "../src/workspaces/fields/site-manager/finance/export/xlsx-transactions.js";

const context: WorkbookContext = {
  projectCode: "PRJ-01",
  projectName: "North House",
  managerName: "Maya",
  weekStart: "2026-12-01",
  weekEnd: "2026-12-03",
  generatedDate: "2026-12-02",
  areas: [
    { id: "area-b", code: "B02", name: "Finishing" },
    { id: "area-a", code: "A01", name: "Structure" },
  ],
};

function expense(overrides: Partial<ManagerExpenseRow> = {}): ManagerExpenseRow {
  return {
    id: "expense-1",
    expenseDate: new Date("2026-12-01T04:00:00.000Z"),
    projectId: "project-1",
    projectCode: "PRJ-01",
    projectName: "North House",
    areaId: "area-a",
    areaCode: "A01",
    areaName: "Structure",
    supervisorId: "supervisor-1",
    supervisorName: "Maya",
    category: "MATERIAL_SUPPLIES",
    description: "Concrete bags",
    amount: 150_000n,
    proofPhotoCount: 2n,
    ...overrides,
  };
}

describe("site manager xlsx export building blocks", () => {
  it("escapes XML and removes invalid XML control/noncharacter codepoints", () => {
    expect(xml("A&B<\"'\u0001\u0008\u0009\u000a\u000d\ufffe\uffff🙂"))
      .toBe("A&amp;B&lt;&quot;&apos;\u0009\u000a\u000d🙂");
    expect(xml("\ud800x\udc00")).toBe("x");
  });

  it("renders literal and formula cells with numeric/string value types and row heights", () => {
    expect(cell("B2", "hello & goodbye")).toContain('t="inlineStr"');
    expect(cell("B2", "hello & goodbye")).toContain("hello &amp; goodbye");
    expect(cell("C2", 42)).toBe('<c r="C2" s="20"><v>42</v></c>');
    expect(cell("D2", "cached", 7, "A1&1")).toBe('<c r="D2" s="7" t="str"><f>A1&amp;1</f><v>cached</v></c>');
    expect(cell("E2", 0, 9, "SUM(A1:A2)")).toBe('<c r="E2" s="9"><f>SUM(A1:A2)</f><v>0</v></c>');
    expect(row(8, ["<c/>"])).toContain('ht="28"');
    expect(row(9, [], 42)).toBe('<row r="9" ht="42" customHeight="1"></row>');
  });

  it("converts ISO dates to Excel serials and carries worksheet template parts through", () => {
    expect(dateSerial("1899-12-30T18:30:00.000Z")).toBe(0);
    expect(dateSerial("2026-12-01T11:00:00.000Z")).toBe(46357);
    const template = '<worksheet><dimension ref="A1"/><sheetData/><drawing r:id="rId2"/><tableParts count="1"><tablePart r:id="rId3"/></tableParts></worksheet>';
    const sheet = sheetXml(template, ["<row r=\"2\"/>", "<row r=\"3\"/>"], 3, ["B2:C2", "D2:D3"], "<autoFilter ref=\"B2\"/>");
    expect(sheet).toContain('<dimension ref="B2:K3"/>');
    expect(sheet).toContain("<mergeCells count=\"2\"><mergeCell ref=\"B2:C2\"/><mergeCell ref=\"D2:D3\"/></mergeCells>");
    expect(sheet).toContain("<autoFilter ref=\"B2\"/>");
    expect(sheet).toContain('<drawing r:id="rId2"/>');
    expect(sheet).toContain('<tableParts count="1"><tablePart r:id="rId3"/></tableParts>');
    expect(sheetXml("<worksheet><sheetData/></worksheet>", [], 1, [], ""))
      .toContain("<pageMargins");
  });

  it("guards Excel precision and aggregates sorted/filtered areas, categories, supervisors, and dates", () => {
    expect(excelAmount(999_999_999_999_999n)).toBe(999_999_999_999_999);
    expect(excelAmount(-999_999_999_999_999n)).toBe(-999_999_999_999_999);
    expect(() => excelAmount(1_000_000_000_000_000n)).toThrow(expect.objectContaining({ code: "EXPENSE_EXPORT_PRECISION" }));
    expect(() => excelAmount(-1_000_000_000_000_000n)).toThrow(expect.objectContaining({ code: "EXPENSE_EXPORT_PRECISION" }));

    const rows = [
      expense(),
      expense({ id: "expense-2", areaId: "area-a", supervisorName: "Rizal", category: "MEAL", description: "Lunch", amount: 50_000n, proofPhotoCount: 1n, expenseDate: new Date("2026-12-02T04:00:00.000Z") }),
      expense({ id: "expense-3", areaId: "area-c", areaCode: "C03", areaName: "Roof", supervisorName: "Maya", category: "OTHER", description: "Misc", amount: 20_000n, proofPhotoCount: 0n, expenseDate: new Date("2026-12-03T04:00:00.000Z") }),
    ];
    const data = workbookData(rows, context);
    expect(data.total).toBe(220_000);
    expect(data.photos(rows)).toBe(3);
    expect(data.areas).toEqual([
      { id: "area-a", code: "A01", name: "Structure", amount: 200_000, count: 2, photos: 3, supervisor: "Maya, Rizal" },
      { id: "area-b", code: "B02", name: "Finishing", amount: 0, count: 0, photos: 0, supervisor: "—" },
      { id: "area-c", code: "C03", name: "Roof", amount: 20_000, count: 1, photos: 0, supervisor: "Maya" },
    ]);
    expect(data.categories).toHaveLength(CATEGORIES.length);
    expect(data.categories.find((category) => category.key === "MATERIAL_SUPPLIES")).toMatchObject({ count: 1, amount: 150_000, photos: 2 });
    expect(data.days).toEqual([
      { date: "2026-12-01", amount: 150_000, count: 1, photos: 2 },
      { date: "2026-12-02", amount: 50_000, count: 1, photos: 1 },
    ]);

    const filtered = workbookData(rows, { ...context, areaId: "area-a" });
    expect(filtered.areas.map((area) => area.id)).toEqual(["area-a"]);
    expect(workbookData([], { ...context, weekStart: "2026-12-04", weekEnd: "2026-12-07" }).days).toEqual([]);
  });

  it("updates category/value/title chart caches and leaves missing tags unchanged", () => {
    const chart = '<chart><cat>old</cat><val>old</val><tx><strRef>old</strRef></tx></chart>';
    const result = updateExpenseChart(chart, 11, 12, "F", ["A&B", "<Deck>"], [150_000, 50_000], "F10");
    expect(result).toContain("$C$11:$C$12");
    expect(result).toContain("A&amp;B");
    expect(result).toContain("&lt;Deck&gt;");
    expect(result).toContain("$F$11:$F$12");
    expect(result).toContain("150000");
    expect(result).toContain("'Dashboard &amp; Rekap'!F10");
    expect(updateExpenseChart("<chart/>", 1, 1, "F", [], [], "F1")).toBe("<chart/>");
  });

  it("builds dashboard sheet for populated and empty datasets, with formula and fallback paths", () => {
    const template = '<worksheet><dimension ref="A1"/><sheetData/><drawing r:id="rId1"/></worksheet>';
    const empty = dashboardSheet(template, [], { ...context, areas: [] });
    expect(empty.xml).toContain("Tidak ada area");
    expect(empty.xml).toContain("Rata-rata tidak tersedia");
    expect(empty.xml).toContain("Estimasi tidak tersedia");
    expect(empty.xml).toContain("<drawing r:id=\"rId1\"/>");
    expect(empty.areaFirst).toBe(11);
    expect(empty.areaLast).toBe(11);

    const populated = dashboardSheet(template, [expense()], context);
    expect(populated.xml).toContain("TOTAL PENGELUARAN");
    expect(populated.xml).toContain("SUM(TblTransaksi[Nominal (Rp)])");
    expect(populated.xml).toContain("TOTAL KATEGORI");
    expect(populated.xml).toContain("Hari dengan transaksi: 1");
    expect(populated.xml).toContain("IF(B6=0,0,1)");
    expect(populated.xml).toContain("SUM(E11:E12)");
    expect(populated.data.total).toBe(150_000);
    expect(populated.areaLast).toBe(12);
  });

  it("builds transaction sheets with category labels, filters, and empty fallback bounds", () => {
    const empty = transactionSheet("<worksheet><sheetData/></worksheet>", [], context);
    expect(empty.last).toBe(8);
    expect(empty.xml).toContain("SUBTOTAL(3,TblTransaksi[No.])");
    expect(empty.xml).toContain("E8:E8");

    const populated = transactionSheet("<worksheet><dimension ref=\"B2:K31\"/><sheetData/></worksheet>", [expense({ category: "OTHER" })], context);
    expect(populated.last).toBe(8);
    expect(populated.xml).toContain("Lainnya");
    expect(populated.xml).toContain("Concrete bags");
    expect(populated.xml).toContain("SUBTOTAL(9,TblTransaksi[Foto Bukti])");
    expect(populated.xml).toContain("SM_CATEGORIES");
  });
});
