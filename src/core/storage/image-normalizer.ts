import { withImageCapacity } from "./image-capacity.js";
import { Worker } from "node:worker_threads";
import { ResponseError } from "../errors/response-error.util.js";

const WORKER_SOURCE = `
const { parentPort, workerData } = require('node:worker_threads');
(async () => {
  const sharp = require(workerData.sharpModule);
  sharp.cache(false); sharp.concurrency(1);
  const input = Buffer.from(workerData.bytes);
  const heic = workerData.mime === 'image/heic' || workerData.mime === 'image/heif';
  let pipeline;
  if (heic) {
    const decode = require(workerData.heicModule);
    const images = await decode.all({ buffer: input });
    try {
      const first = images[0];
      if (!first) throw Error('Invalid HEIC image');
      if (first.width * first.height > 25000000) throw Error('Image too large');
      const image = await first.decode();
      if (image.width * image.height > 25000000) throw Error('Image too large');
      pipeline = sharp(Buffer.from(image.data), { raw: { width: image.width, height: image.height, channels: 4 } });
    } finally { images.dispose(); }
  } else {
    const expected = { 'image/jpeg': 'jpeg', 'image/png': 'png', 'image/webp': 'webp' }[workerData.mime];
    pipeline = sharp(input, { limitInputPixels: 25000000, failOn: 'warning' });
    const meta = await pipeline.metadata();
    if (!expected || meta.format !== expected || (meta.pages || 1) !== 1) throw Error('Invalid image format');
  }
  const base = pipeline.rotate().flatten({ background: '#ffffff' });
  const sides = workerData.pdf ? [1000, 800, 640, 512] : [1600, 1280, 1000, 800];
  const qualities = workerData.pdf ? [60, 55, 50, 45] : [80, 75, 70, 65];
  const limit = workerData.pdf ? 192 * 1024 : 1024 * 1024;
  let bytes;
  for (let index = 0; index < sides.length; index++) {
    bytes = await base.clone().resize({ width: sides[index], height: sides[index], fit: 'inside', withoutEnlargement: true })
      .jpeg({ quality: qualities[index], mozjpeg: true }).toBuffer();
    if (bytes.length <= limit) break;
  }
  if (!bytes || bytes.length > limit) throw Error('Normalized image too large');
  parentPort.postMessage({ bytes });
})().catch(error => parentPort.postMessage({ error: /pixel limit|too large/i.test(error.message) ? 'LIMIT' : 'INVALID' }));`;

/** Hard worker deadline also bounds HEIC's synchronous/WASM decoder work. */
export async function normalizeImage(bytes: Buffer, mimeType: string, pdf = false, signal?: AbortSignal): Promise<Buffer> {
  return withImageCapacity(() => runWorker(bytes, mimeType, pdf, signal), signal);
}

function runWorker(bytes: Buffer, mime: string, pdf: boolean, signal?: AbortSignal): Promise<Buffer> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(WORKER_SOURCE, { eval: true, workerData: { bytes, mime, pdf, sharpModule: require.resolve("sharp"), heicModule: require.resolve("heic-decode") }, resourceLimits: { maxOldGenerationSizeMb: 256 } });
    let settled = false;
    const finish = (result?: Buffer, limit = false) => {
      if (settled) return;
      settled = true; clearTimeout(timer); signal?.removeEventListener("abort", abort);
      const done = () => result ? resolve(result) : reject(new ResponseError(limit ? "FILE_TOO_LARGE" : "UNSUPPORTED_FILE_TYPE", limit ? "Resolusi atau ukuran foto melebihi batas aman. Pilih foto yang lebih kecil." : "Foto tidak dapat diproses. Pilih JPG, PNG, atau HEIC yang valid."));
      void worker.terminate().then(done, done);
    };
    const abort = () => finish();
    const timer = setTimeout(() => finish(), 15_000);
    signal?.addEventListener("abort", abort, { once: true });
    if (signal?.aborted) abort();
    worker.once("message", (message: { bytes?: Uint8Array; error?: string }) => finish(message.bytes ? Buffer.from(message.bytes) : undefined, message.error === "LIMIT"));
    worker.once("error", () => finish());
    worker.once("exit", () => finish());
  });
}
