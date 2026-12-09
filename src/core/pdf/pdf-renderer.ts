import { Worker } from "node:worker_threads";
import type { TDocumentDefinitions } from "pdfmake/interfaces.js";
import { ResponseError } from "../errors/response-error.util.js";

let active = 0;
const SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
 const pdf = require(workerData.module); const fonts = require(workerData.fonts);
 const allowed = new Set(Object.values(fonts.Roboto || {}));
 pdf.setFonts(fonts); pdf.setUrlAccessPolicy(() => false); pdf.setLocalAccessPolicy(path => allowed.has(path));
 pdf.addTableLayouts({ archiGrid: {
  hLineWidth: () => 0.6, vLineWidth: () => 0.6, hLineColor: () => '#52525B', vLineColor: () => '#52525B',
  paddingLeft: () => 8, paddingRight: () => 8, paddingTop: () => 5, paddingBottom: () => 5
 }});
 const doc = JSON.parse(workerData.doc);
 if (workerData.footer) doc.footer = (page, total) => {
   const footer = JSON.parse(workerData.footer);
   footer.columns[1].text = 'Halaman ' + page + ' dari ' + total; return footer;
 };
 const bytes = await pdf.createPdf(doc).getBuffer();
 if (bytes.length > 25 * 1024 * 1024) throw Error('PDF too large');
 parentPort.postMessage({ bytes });
})().catch(error => parentPort.postMessage({ error: error.message === 'PDF too large' ? 'TOO_LARGE' : 'FAILED' }));`;

/** Isolate CPU/rendering work so an export deadline can actually terminate it. */
export async function renderPdf(doc: TDocumentDefinitions, signal: AbortSignal): Promise<Buffer> {
  signal.throwIfAborted();
  if (active >= 1) throw new ResponseError("RATE_LIMITED");
  active += 1;
  try { return await renderWorker(doc, signal); }
  finally { active -= 1; }
}

function renderWorker(doc: TDocumentDefinitions, signal: AbortSignal): Promise<Buffer> {
  const footer = typeof doc.footer === "function" ? JSON.stringify((doc.footer as (p: number, n: number) => unknown)(1, 1)) : null;
  const serialized = JSON.stringify(doc, (key, value: unknown) => key === "layout" && typeof value === "object" ? "archiGrid" : value);
  return new Promise((resolve, reject) => {
    const worker = new Worker(SOURCE, { eval: true, resourceLimits: { maxOldGenerationSizeMb: 256 },
      workerData: { doc: serialized, footer, module: require.resolve("pdfmake"), fonts: require.resolve("pdfmake/fonts/Roboto.js") } });
    let settled = false;
    const finish = (bytes?: Uint8Array, tooLarge = false) => {
      if (settled) return;
      settled = true; signal.removeEventListener("abort", abort); void worker.terminate();
      if (bytes) resolve(Buffer.from(bytes));
      else reject(new ResponseError(tooLarge ? "PDF_EXPORT_TOO_LARGE" : "PDF_PHOTO_UNAVAILABLE", tooLarge ? "Rentang PDF terlalu besar. Pilih rentang yang lebih kecil." : "PDF belum dapat dibuat. Coba kembali."));
    };
    const abort = () => finish();
    signal.addEventListener("abort", abort, { once: true });
    if (signal.aborted) abort();
    worker.once("message", (message: { bytes?: Uint8Array; error?: string }) => finish(message.bytes, message.error === "TOO_LARGE"));
    worker.once("error", () => finish()); worker.once("exit", () => finish());
  });
}
