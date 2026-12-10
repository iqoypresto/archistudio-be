import { deflateRawSync, inflateRawSync } from "node:zlib";
/** Bounded ZIP adapter for the immutable XLSX asset. Never extracts paths or accepts uploads. */
function crc32(bytes: Buffer) {
  let crc = 0xffffffff;
  for (const byte of bytes) {
    crc ^= byte;
    for (let bit = 0; bit < 8; bit++) crc = (crc >>> 1) ^ ((crc & 1) ? 0xedb88320 : 0);
  }
  return (crc ^ 0xffffffff) >>> 0;
}
export function readXlsxZip(bytes: Buffer): Map<string, Buffer> {
  const end = bytes.length - 22;
  if (end < 0 || bytes.readUInt32LE(end) !== 0x06054b50) throw new Error("Invalid XLSX archive");
  let offset = bytes.readUInt32LE(end + 16);
  const count = bytes.readUInt16LE(end + 10); const entries = new Map<string, Buffer>();
  if (count > 100 || bytes.length > 10_000_000) throw new Error("XLSX asset exceeds limits");
  for (let index = 0; index < count; index++) {
    if (bytes.readUInt32LE(offset) !== 0x02014b50) throw new Error("Invalid XLSX directory");
    const method = bytes.readUInt16LE(offset + 10); const size = bytes.readUInt32LE(offset + 20);
    const length = bytes.readUInt16LE(offset + 28); const local = bytes.readUInt32LE(offset + 42);
    const name = bytes.subarray(offset + 46, offset + 46 + length).toString("utf8");
    if (entries.has(name) || name.includes("..") || size > 10_000_000) throw new Error("Invalid XLSX entry");
    const start = local + 30 + bytes.readUInt16LE(local + 26) + bytes.readUInt16LE(local + 28);
    const compressed = bytes.subarray(start, start + size);
    if (method !== 0 && method !== 8) throw new Error("Unsupported XLSX compression");
    const data = method === 8 ? inflateRawSync(compressed, { maxOutputLength: 10_000_000 }) : compressed;
    if (crc32(data) !== bytes.readUInt32LE(offset + 16)) throw new Error("Invalid XLSX checksum");
    entries.set(name, data);
    offset += 46 + length + bytes.readUInt16LE(offset + 30) + bytes.readUInt16LE(offset + 32);
  }
  return entries;
}
export function writeXlsxZip(entries: Map<string, Buffer>) {
  const locals: Buffer[] = []; const directory: Buffer[] = []; let offset = 0;
  for (const [name, data] of entries) {
    const filename = Buffer.from(name); const compressed = deflateRawSync(data);
    const crc = crc32(data); const local = Buffer.alloc(30); const central = Buffer.alloc(46);
    local.writeUInt32LE(0x04034b50); local.writeUInt16LE(20, 4); local.writeUInt16LE(0x800, 6); local.writeUInt16LE(8, 8);
    local.writeUInt16LE(33, 12); central.writeUInt16LE(33, 14);
    local.writeUInt32LE(crc, 14); local.writeUInt32LE(compressed.length, 18); local.writeUInt32LE(data.length, 22); local.writeUInt16LE(filename.length, 26);
    central.writeUInt32LE(0x02014b50); central.writeUInt16LE(20, 4); central.writeUInt16LE(20, 6); central.writeUInt16LE(0x800, 8); central.writeUInt16LE(8, 10);
    central.writeUInt32LE(crc, 16); central.writeUInt32LE(compressed.length, 20); central.writeUInt32LE(data.length, 24); central.writeUInt16LE(filename.length, 28); central.writeUInt32LE(offset, 42);
    locals.push(local, filename, compressed); directory.push(central, filename); offset += local.length + filename.length + compressed.length;
  }
  const central = Buffer.concat(directory); const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50); end.writeUInt16LE(entries.size, 8); end.writeUInt16LE(entries.size, 10);
  end.writeUInt32LE(central.length, 12); end.writeUInt32LE(offset, 16);
  return Buffer.concat([...locals, central, end]);
}
