import { cell, row, dateSerial, sheetXml } from "./xlsx-cell.js";
import { CATEGORIES, excelAmount, type SharedExpenseExportRow, type WorkbookContext } from "./xlsx-data.js";

export function transactionSheet(template: string, transactions: SharedExpenseExportRow[], context: WorkbookContext) {
  const last = Math.max(8, transactions.length + 7);
  const total = excelAmount(transactions.reduce((sum, t) => sum + t.amount, 0n));
  const photos = transactions.reduce((sum, t) => sum + Number(t.proofPhotoCount), 0);
  const reportTitle = context.reportTitle ?? "LAPORAN PENGELUARAN SITE MANAGER";
  const actorLabel = context.actorLabel ?? "SM";
  const rows = [
    row(2, [cell("B2", `${reportTitle} — DATA TRANSAKSI`, 1)], 32),
    row(3, [cell("B3", `${context.projectCode} — ${context.projectName} | ${context.weekStart} – ${context.weekEnd} | ${actorLabel}: ${context.managerName}`, 3)], 30),
    row(4, [cell("B4", "Snapshot aplikasi. Filter tabel hanya memengaruhi subtotal baris 5; Dashboard merangkum seluruh data ekspor. Mengedit file tidak mengubah aplikasi.", 74)], 32),
    row(5, [
      cell("B5", transactions.length, 21, "SUBTOTAL(3,TblTransaksi[No.])"),
      cell("C5", "Transaksi terfilter", 20),
      cell("J5", total, 22, "SUBTOTAL(9,TblTransaksi[Nominal (Rp)])"),
      cell("K5", photos, 21, "SUBTOTAL(9,TblTransaksi[Foto Bukti])"),
    ]),
    row(
      7,
      ["No.", "Tanggal", "Project", "Kode Area", "Nama Area", "Supervisor", "Kategori", "Keterangan", "Nominal (Rp)", "Foto Bukti"].map((s, i) =>
        cell(`${String.fromCharCode(66 + i)}7`, s, i === 8 ? 73 : 71),
      ),
      30,
    ),
  ];
  transactions.forEach((t, index) => {
    const r = index + 8;
    rows.push(
      row(
        r,
        [
          cell(`B${r}`, index + 1, 21),
          cell(`C${r}`, dateSerial(t.expenseDate.toISOString()), 89),
          cell(`D${r}`, t.projectCode, 48),
          cell(`E${r}`, t.areaCode, 19),
          cell(`F${r}`, t.areaName, 20),
          cell(`G${r}`, t.supervisorName, 20),
          cell(`H${r}`, CATEGORIES.find((c) => c.key === t.category)?.label ?? t.category, 20),
          cell(`I${r}`, t.description, 74),
          cell(`J${r}`, excelAmount(t.amount), 22),
          cell(`K${r}`, Number(t.proofPhotoCount), 21),
        ],
        42,
      ),
    );
  });
  const validation = `<dataValidations count="2"><dataValidation sqref="E8:E${last}" showErrorMessage="1" allowBlank="1" type="list"><formula1>SM_AREAS</formula1></dataValidation><dataValidation sqref="H8:H${last}" showErrorMessage="1" allowBlank="1" type="list"><formula1>SM_CATEGORIES</formula1></dataValidation></dataValidations>`;
  return { xml: sheetXml(template, rows, last, ["B2:K2", "B3:K3", "B4:K4", "C5:I5"], validation), last };
}
