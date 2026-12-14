import type { Content, TDocumentDefinitions } from "pdfmake/interfaces.js";
import type { DailyReportDetail } from "../../../../shared/reporting/report.type.js";

export function supervisorReportPdfDefinition(report: DailyReportDetail, photos: { image: string; caption: string | null }[]): TDocumentDefinitions {
  const zone = report.project.timezone;
  const date = new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeZone: zone }).format(new Date(report.reportDate));
  const sent = report.submittedAt ? new Intl.DateTimeFormat("id-ID", { dateStyle: "long", timeStyle: "short", timeZone: zone }).format(new Date(report.submittedAt)) : "Tidak tersedia";
  const noWork = report.reportType === "NO_WORK";
  const sections = [{ title: noWork ? "Alasan tidak ada pekerjaan" : "Pekerjaan hari ini", text: noWork ? report.noWorkReason : report.progressText }];
  if (report.obstaclesText) sections.push({ title: "Kendala lapangan", text: report.obstaclesText });
  if (report.tomorrowPlanText) sections.push({ title: "Rencana berikutnya", text: report.tomorrowPlanText });
  const content: Content[] = [
    { text: "ArchiStudio", bold: true, fontSize: 12, margin: [0, 0, 0, 8] },
    { text: noWork ? "Laporan Tidak Ada Pekerjaan" : "Laporan Harian Supervisor", bold: true, fontSize: 19, margin: [0, 0, 0, 16] },
    { text: `Nomor laporan: ${report.reportNumber}` },
    { text: `Project: ${report.project.code} - ${report.project.name}` },
    { text: `Area: ${report.area.code} - ${report.area.name}` },
    { text: `Tanggal laporan: ${date}` },
    { text: `Supervisor: ${report.supervisor.name}` },
    { text: `Jabatan: ${report.supervisor.jobTitle || "Supervisor"}` },
    { text: `Dikirim: ${sent} (${zone})` },
    { text: `Ketepatan waktu: ${report.isLate ? "Terlambat" : "Tepat waktu"}` },
  ];
  if (report.weather) content.push({ text: `Cuaca: ${{ CERAH: "Cerah", BERAWAN: "Berawan", HUJAN: "Hujan" }[report.weather]}` });
  if (report.workerCount !== null) content.push({ text: `Pekerja: ${report.workerCount} orang` });
  for (const section of sections) content.push(
    { text: section.title, bold: true, fontSize: 13, margin: [0, 18, 0, 8] },
    { text: section.text || "Tidak dicantumkan.", preserveLeadingSpaces: true },
  );
  content.push({ text: `Dokumentasi (${photos.length} foto)`, bold: true, fontSize: 13, margin: [0, 18, 0, 12] });
  for (const photo of photos) content.push({ unbreakable: true, stack: [
    { image: photo.image, fit: [475, 270], alignment: "center" },
    { text: photo.caption || "", fontSize: 10, margin: [0, 8, 0, 18] },
  ] });
  return { pageSize: "A4", pageMargins: [40, 40, 40, 40], info: { title: report.reportNumber, author: "ArchiStudio" },
    defaultStyle: { font: "Roboto", fontSize: 11, lineHeight: 1.25 }, content,
    footer: (page, total) => ({ columns: [{ text: "ArchiStudio / Laporan Supervisor" }, { text: `Halaman ${page} dari ${total}`, alignment: "right" }], margin: [40, 0, 40, 0], fontSize: 9 }) };
}
