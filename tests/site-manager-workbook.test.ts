import { describe, expect, it } from "vitest";
import fixture from "./fixtures/site-manager-expenses.json";
import { buildManagerExpenseWorkbook } from "../src/workspaces/fields/site-manager/finance/export/manager-expense-workbook.js";
import { readXlsxZip } from "../src/workspaces/fields/site-manager/finance/export/xlsx-zip.js";
import type { ManagerExpenseRow } from "../src/workspaces/fields/site-manager/finance/manager-expense.repository.js";
import type { WorkbookContext } from "../src/workspaces/fields/site-manager/finance/export/xlsx-data.js";
const context: WorkbookContext = { projectCode: "PRJ-01", projectName: "Gedung Utama", managerName: "SM Dummy", weekStart: "2026-12-07", weekEnd: "2026-12-13", generatedDate: "2026-12-10", areas: fixture.areas };
const rows: ManagerExpenseRow[] = fixture.rows.map(r => ({ ...r, category: r.category as ManagerExpenseRow["category"], expenseDate: new Date(r.expenseDate), amount: BigInt(r.amount), proofPhotoCount: BigInt(r.proofPhotoCount) }));
function render(data = rows, ctx = context) { const zip = readXlsxZip(buildManagerExpenseWorkbook(data, ctx)); return { zip, text: (name: string) => zip.get(name)!.toString("utf8") }; }
describe("SM AC10–12: two-sheet template workbook, chart caches, formulas and safe literals", () => {
  it("reconciles 24 transactions / Rp16,830,000 / 36 photos with two native charts", () => {
    expect(rows.reduce((sum, r) => sum + r.amount, 0n)).toBe(16830000n);
    const { text, zip } = render();
    expect([...zip.keys()].filter(n => /^xl\/charts\/chart\d.xml$/.test(n))).toHaveLength(2);
    expect(text("xl/workbook.xml")).toContain('name="Dashboard &amp; Rekap"');
    expect(text("xl/workbook.xml")).toContain('name="Data Transaksi"');
    expect(text("xl/worksheets/sheet1.xml")).toMatch(/r="B6"[^>]*><f>[^<]*<\/f><v>16830000<\/v>/);
    expect(text("xl/worksheets/sheet1.xml")).toMatch(/r="H6"[^>]*><f>[^<]*<\/f><v>36<\/v>/);
    expect(text("xl/tables/table1.xml")).toContain('ref="B7:K31"');
    expect(text("xl/worksheets/sheet2.xml")).toContain('topLeftCell="A8"');
    expect(text("xl/charts/chart1.xml")).toContain('<strCache><ptCount val="4"/>');
    expect(text("xl/charts/chart2.xml")).toContain('<numCache>');
    expect(text("xl/workbook.xml")).toContain('_xlnm.Print_Area');
    expect(text("xl/worksheets/sheet2.xml")).toContain('SUBTOTAL(9,TblTransaksi[Nominal (Rp)])');
  });
  it.each([0, 1, 7])("handles %i areas and no data without fictitious transactions or 100%% completeness", count => {
    const areas = Array.from({ length: count }, (_, i) => ({ id: `area${i}`, code: `A${i}`, name: `Area ${i}` }));
    const { text } = render([], { ...context, areas });
    const dashboard = text("xl/worksheets/sheet1.xml");
    expect(dashboard).toContain("Tidak tersedia");
    expect(dashboard).not.toContain("100% transaksi");
    expect(text("xl/worksheets/sheet2.xml")).not.toContain('r="B8"');
    expect(text("xl/tables/table1.xml")).toContain('ref="B7:K8"');
    expect(text("xl/charts/chart1.xml")).toContain(`<ptCount val="${count}"/>`);
  });
  it("expands tables beyond dummy rows, preserves original supervisor and escapes formula injection as literal text", () => {
    const malicious = '=HYPERLINK("https://untrusted.test","X")<&';
    const data = Array.from({ length: 52 }, (_, i) => ({ ...rows[i % rows.length]!, id: `e${i}`, description: malicious, supervisorName: "Supervisor pembuat lama" }));
    const { text } = render(data);
    expect(text("xl/tables/table1.xml")).toContain('ref="B7:K59"');
    expect(text("xl/worksheets/sheet2.xml")).toContain('t="inlineStr"><is><t xml:space="preserve">=HYPERLINK');
    expect(text("xl/worksheets/sheet2.xml")).toContain('&lt;&amp;');
    expect(text("xl/worksheets/sheet2.xml")).toContain("Supervisor pembuat lama");
    expect(text("xl/worksheets/sheet2.xml")).not.toContain("<f>INDEX");
  });
  it("rejects values outside 15-digit Excel precision including aggregate overflow", () => {
    expect(() => render([{ ...rows[0]!, amount: 1000000000000000n }])).toThrow(expect.objectContaining({ code: "EXPENSE_EXPORT_PRECISION" }));
  });
});
