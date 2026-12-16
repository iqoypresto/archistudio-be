import { cell, row, dateSerial, sheetXml } from "./xlsx-cell.js";
import { workbookData, type SharedExpenseExportRow, type WorkbookContext } from "./xlsx-data.js";

export function dashboardSheet(template: string, transactions: SharedExpenseExportRow[], context: WorkbookContext) {
  const d = workbookData(transactions, context); const n = Math.max(1, d.areas.length);
  const reportTitle = context.reportTitle ?? "LAPORAN PENGELUARAN SITE MANAGER";
  const areaTotal = 11 + n, categoryTitle = areaTotal + 3, categoryFirst = categoryTitle + 2, categoryTotal = categoryFirst + 5;
  const matrixTitle = categoryTotal + 2, matrixFirst = matrixTitle + 2, matrixTotal = matrixFirst + n;
  const trendTitle = matrixTotal + 2, trendFirst = trendTitle + 2, trendTotal = trendFirst + Math.max(1, d.days.length);
  const visual = trendTotal + 3; const merges: string[] = ["B2:G2", "H2:I2", "B3:F3", "G3:I3"];
  const rows: string[] = []; const add = (index: number, values: (string | number)[], styles?: number[]) => rows.push(row(index, values.map((v, i) => cell(String.fromCharCode(66 + i) + index, v, styles?.[i] ?? 20))));
  const title = (index: number, label: string) => { rows.push(row(index, [cell(`B${index}`, label, 14)])); merges.push(`B${index}:I${index}`); };
  rows.push(row(2, [cell("B2", `${reportTitle} — DASHBOARD & REKAP`, 1), cell("H2", "EKSPOR DATA", 2)], 32));
  rows.push(row(3, [cell("B3", `${context.projectCode} — ${context.projectName} | ${context.weekStart} – ${context.weekEnd}`, 3), cell("G3", `${context.managerName} | ${context.generatedDate}`, 4)], 30));
  rows.push(row(4, [cell("B4", `Cakupan: ${context.areaId ? d.areas.map(a => a.name).join(", ") : "Semua area berizin"}; ${context.category ?? "Semua kategori"}. Dashboard tetap seluruh dataset ekspor; filter lokal hanya subtotal Data Transaksi.`, 74)], 36)); merges.push("B4:I4");
  rows.push(row(5, [cell("B5", "TOTAL PENGELUARAN", 77), cell("D5", "JUMLAH TRANSAKSI", 77), cell("F5", "RATA-RATA / HARI AKTIF", 77), cell("H5", "FOTO BUKTI", 77)]));
  const activeDays = d.days.filter(day => day.count > 0).length;
  rows.push(row(6, [cell("B6", d.total, 79, "SUM(TblTransaksi[Nominal (Rp)])"), cell("D6", transactions.length, 81, "COUNT(TblTransaksi[No.])"),
    activeDays ? cell("F6", d.total / activeDays, 82, `IFERROR(B6/COUNTIF(D${trendFirst}:D${trendTotal - 1},">0"),0)`) : cell("F6", "—", 82), cell("H6", d.photos(transactions), 83, "SUM(TblTransaksi[Foto Bukti])")], 36));
  rows.push(row(7, [cell("B7", transactions.length ? `Rata-rata Rp ${Math.round(d.total / transactions.length).toLocaleString("id-ID")} / transaksi` : "Rata-rata tidak tersedia", 84),
    cell("D7", `${d.areas.filter(a => a.count).length} dari ${d.areas.length} area bertransaksi`, 84),
    cell("F7", activeDays ? `Estimasi 7 hari: Rp ${Math.round(d.total / activeDays * 7).toLocaleString("id-ID")}` : "Estimasi tidak tersedia", 84),
    cell("H7", transactions.length ? `${Math.round(transactions.filter(t => Number(t.proofPhotoCount) > 0).length / transactions.length * 100)}% transaksi berbukti` : "Tidak tersedia", 84)], 36));
  for (const r of [5, 6, 7]) for (const column of ["B:C", "D:E", "F:G", "H:I"]) { const [a, b] = column.split(":"); merges.push(`${a}${r}:${b}${r}`); }
  title(9, "1. REKAP PENGELUARAN PER AREA & SUPERVISOR");
  add(10, ["Kode Area", "Nama Area", "Supervisor pembuat", "Transaksi", "Nominal (Rp)", "Rata-rata / Tx", "Persentase", "Foto Bukti"], [16, 17, 17, 16, 18, 18, 16, 16]);
  for (let i = 0; i < n; i++) {
    const a = d.areas[i], r = 11 + i;
    if (!a) { add(r, ["", "Tidak ada area", "—", 0, 0, 0, 0, 0]); continue; }
    rows.push(row(r, [cell(`B${r}`, a.code, 19), cell(`C${r}`, a.name), cell(`D${r}`, a.supervisor),
      cell(`E${r}`, a.count, 21, `COUNTIFS(TblTransaksi[Kode Area],B${r})`), cell(`F${r}`, a.amount, 22, `SUMIFS(TblTransaksi[Nominal (Rp)],TblTransaksi[Kode Area],B${r})`),
      cell(`G${r}`, a.count ? a.amount / a.count : 0, 22, `IFERROR(F${r}/E${r},0)`), cell(`H${r}`, d.total ? a.amount / d.total : 0, 23, `IFERROR(F${r}/$B$6,0)`),
      cell(`I${r}`, a.photos, 21, `SUMIFS(TblTransaksi[Foto Bukti],TblTransaksi[Kode Area],B${r})`)], 36));
  }
  add(areaTotal, ["TOTAL AREA", "", "", transactions.length, d.total, transactions.length ? d.total / transactions.length : 0, d.total ? 1 : 0, d.photos(transactions)], [29, 29, 29, 31, 32, 32, 33, 31]);
  title(categoryTitle, "2. REKAP PENGELUARAN PER KATEGORI");
  add(categoryTitle + 1, ["No.", "Kategori", "Transaksi", "Nominal (Rp)", "Rata-rata / Tx", "Persentase", "Foto Bukti", ""], [16, 17, 16, 18, 18, 16, 16, 16]);
  d.categories.forEach((c, i) => { const r = categoryFirst + i; rows.push(row(r, [cell(`B${r}`, i + 1, 21), cell(`C${r}`, c.label),
    cell(`D${r}`, c.count, 21, `COUNTIFS(TblTransaksi[Kategori],C${r})`), cell(`E${r}`, c.amount, 22, `SUMIFS(TblTransaksi[Nominal (Rp)],TblTransaksi[Kategori],C${r})`),
    cell(`F${r}`, c.count ? c.amount / c.count : 0, 22, `IFERROR(E${r}/D${r},0)`), cell(`G${r}`, d.total ? c.amount / d.total : 0, 23, `IFERROR(E${r}/$B$6,0)`),
    cell(`H${r}`, c.photos, 21, `SUMIFS(TblTransaksi[Foto Bukti],TblTransaksi[Kategori],C${r})`)], 36)); });
  add(categoryTotal, ["TOTAL KATEGORI", "", transactions.length, d.total, transactions.length ? d.total / transactions.length : 0, d.total ? 1 : 0, d.photos(transactions), ""], [29, 29, 31, 32, 32, 33, 31, 29]);
  title(matrixTitle, "3. MATRIKS SILANG PENGELUARAN (AREA × KATEGORI)");
  add(matrixTitle + 1, ["Kode Area", "Nama Area", ...d.categories.map(c => c.label), "Total Area"], [40, 41, 42, 42, 42, 42, 42, 42]);
  for (let i = 0; i < n; i++) {
    const a = d.areas[i], r = matrixFirst + i; const values = d.categories.map((c, j) => {
      const value = d.sum(transactions.filter(t => t.areaId === a?.id && t.category === c.key));
      return cell(`${String.fromCharCode(68 + j)}${r}`, value, 43, `SUMIFS(TblTransaksi[Nominal (Rp)],TblTransaksi[Kode Area],$B${r},TblTransaksi[Kategori],${String.fromCharCode(68 + j)}$${matrixTitle + 1})`);
    });
    rows.push(row(r, [cell(`B${r}`, a?.code ?? "", 19), cell(`C${r}`, a?.name ?? "Tidak ada area"), ...values, cell(`I${r}`, a?.amount ?? 0, 22, `SUM(D${r}:H${r})`)], 36));
  }
  add(matrixTotal, ["TOTAL", "", ...d.categories.map(c => c.amount), d.total], [29, 29, 32, 32, 32, 32, 32, 32]);
  title(trendTitle, "4. TREN PENGELUARAN HARIAN (SAMPAI TANGGAL EKSPOR)");
  rows.push(row(trendTitle + 1, [cell(`B${trendTitle + 1}`, "Tanggal", 16), cell(`D${trendTitle + 1}`, "Transaksi", 16), cell(`E${trendTitle + 1}`, "Nominal (Rp)", 18), cell(`F${trendTitle + 1}`, "Persentase", 16), cell(`G${trendTitle + 1}`, "Foto Bukti", 16)]));
  d.days.forEach((day, i) => { const r = trendFirst + i; rows.push(row(r, [cell(`B${r}`, dateSerial(day.date), 89), cell(`D${r}`, day.count, 21, `COUNTIFS(TblTransaksi[Tanggal],B${r})`),
    cell(`E${r}`, day.amount, 22, `SUMIFS(TblTransaksi[Nominal (Rp)],TblTransaksi[Tanggal],B${r})`), cell(`F${r}`, d.total ? day.amount / d.total : 0, 23, `IFERROR(E${r}/$B$6,0)`), cell(`G${r}`, day.photos, 21, `SUMIFS(TblTransaksi[Foto Bukti],TblTransaksi[Tanggal],B${r})`)])); });
  rows.push(row(trendTotal, [cell(`B${trendTotal}`, "TOTAL HARIAN", 29), cell(`D${trendTotal}`, transactions.length, 31), cell(`E${trendTotal}`, d.total, 32), cell(`G${trendTotal}`, d.photos(transactions), 31)]));
  rows.push(row(trendTotal + 1, [cell(`B${trendTotal + 1}`, `Hari dengan transaksi: ${activeDays}. Estimasi 7 hari hanya perhitungan aritmetika, bukan prediksi biaya.`, 74)], 30)); merges.push(`B${trendTotal + 1}:I${trendTotal + 1}`);
  title(visual, "5. VISUALISASI RINGKAS");
  // Cached totals and live formulas must agree both before and after local Excel edits.
  const totals = [
    { row: areaTotal, first: 11, columns: ["E", "F", "I"] },
    { row: categoryTotal, first: categoryFirst, columns: ["D", "E", "H"] },
    { row: matrixTotal, first: matrixFirst, columns: ["D", "E", "F", "G", "H", "I"] },
    { row: trendTotal, first: trendFirst, columns: ["D", "E", "G"] },
  ];
  const replaceFormula = (ref: string, formula: string) => {
    const pattern = new RegExp(`(<c r="${ref}"[^>]*>)(<v>[^<]*</v>)(</c>)`);
    for (let i = 0; i < rows.length; i++) rows[i] = rows[i]!.replace(pattern, `$1<f>${formula.replace(/&/g, "&amp;").replace(/</g, "&lt;")}</f>$2$3`);
  };
  for (const totalRow of totals) for (const col of totalRow.columns) replaceFormula(`${col}${totalRow.row}`, `SUM(${col}${totalRow.first}:${col}${totalRow.row - 1})`);
  replaceFormula(`G${areaTotal}`, `IFERROR(F${areaTotal}/E${areaTotal},0)`);
  replaceFormula(`H${areaTotal}`, `IF(B6=0,0,1)`);
  replaceFormula(`F${categoryTotal}`, `IFERROR(E${categoryTotal}/D${categoryTotal},0)`);
  replaceFormula(`G${categoryTotal}`, `IF(B6=0,0,1)`);
  return { xml: sheetXml(template, rows, visual + 20, merges, ""), areaFirst: 11, areaLast: 10 + n, categoryFirst, visual, data: d };
}
