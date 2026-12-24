import { describe, expect, it } from "vitest";
import { readXlsxZip, writeXlsxZip } from "../src/workspaces/fields/site-manager/finance/export/xlsx-zip.js";

const END = 0x06054b50;
const CENTRAL = 0x02014b50;

function centralOffset(zip: Buffer): number {
  return zip.readUInt32LE(zip.length - 22 + 16);
}

function storedZip(name: string, data: Buffer): Buffer {
  const compressedZip = writeXlsxZip(new Map([[name, data]]));
  const crc = compressedZip.readUInt32LE(centralOffset(compressedZip) + 16);
  const nameBytes = Buffer.from(name);
  const local = Buffer.alloc(30);
  local.writeUInt32LE(0x04034b50, 0);
  local.writeUInt16LE(20, 4);
  local.writeUInt16LE(0x800, 6);
  local.writeUInt16LE(0, 8);
  local.writeUInt32LE(crc, 14);
  local.writeUInt32LE(data.length, 18);
  local.writeUInt32LE(data.length, 22);
  local.writeUInt16LE(nameBytes.length, 26);
  const directory = Buffer.alloc(46);
  directory.writeUInt32LE(CENTRAL, 0);
  directory.writeUInt16LE(20, 4);
  directory.writeUInt16LE(20, 6);
  directory.writeUInt16LE(0x800, 8);
  directory.writeUInt16LE(0, 10);
  directory.writeUInt32LE(crc, 16);
  directory.writeUInt32LE(data.length, 20);
  directory.writeUInt32LE(data.length, 24);
  directory.writeUInt16LE(nameBytes.length, 28);
  directory.writeUInt32LE(0, 42);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(END, 0);
  end.writeUInt16LE(1, 8);
  end.writeUInt16LE(1, 10);
  end.writeUInt32LE(directory.length + nameBytes.length, 12);
  end.writeUInt32LE(local.length + nameBytes.length + data.length, 16);
  return Buffer.concat([local, nameBytes, data, directory, nameBytes, end]);
}

describe("site manager XLSX ZIP adapter", () => {
  it("round trips deflated entries and supports an empty archive", () => {
    const entries = new Map([["xl/workbook.xml", Buffer.from("<workbook/>" )], ["xl/worksheets/sheet1.xml", Buffer.from("<sheet/>")]]);
    expect(readXlsxZip(writeXlsxZip(entries))).toEqual(entries);
    expect(readXlsxZip(writeXlsxZip(new Map()))).toEqual(new Map());
  });

  it("reads uncompressed ZIP members as well as deflated members", () => {
    const data = Buffer.from("stored content");
    expect(readXlsxZip(storedZip("xl/stored.xml", data))).toEqual(new Map([["xl/stored.xml", data]]));
  });

  it("rejects truncated archives, wrong signatures, excess entry counts, and large archives", () => {
    expect(() => readXlsxZip(Buffer.alloc(21))).toThrow("Invalid XLSX archive");
    const invalidEnd = Buffer.alloc(22);
    expect(() => readXlsxZip(invalidEnd)).toThrow("Invalid XLSX archive");
    const tooMany = writeXlsxZip(new Map());
    tooMany.writeUInt16LE(101, tooMany.length - 22 + 10);
    expect(() => readXlsxZip(tooMany)).toThrow("XLSX asset exceeds limits");
    const large = Buffer.alloc(10_000_001);
    large.writeUInt32LE(END, large.length - 22);
    expect(() => readXlsxZip(large)).toThrow("XLSX asset exceeds limits");
  });

  it("rejects bad directories, duplicate or traversal names, unsupported methods, oversized entries, and bad checksums", () => {
    const baseline = writeXlsxZip(new Map([["a", Buffer.from("one")], ["b", Buffer.from("two")]]));
    const start = centralOffset(baseline);
    const badDirectory = Buffer.from(baseline);
    badDirectory.writeUInt32LE(0, start);
    expect(() => readXlsxZip(badDirectory)).toThrow("Invalid XLSX directory");

    const duplicate = Buffer.from(baseline);
    const secondRecord = start + 46 + 1;
    duplicate[secondRecord + 46] = "a".charCodeAt(0);
    expect(() => readXlsxZip(duplicate)).toThrow("Invalid XLSX entry");
    expect(() => readXlsxZip(writeXlsxZip(new Map([["folder/../secret", Buffer.from("x")]]))))
      .toThrow("Invalid XLSX entry");

    const unsupported = Buffer.from(baseline);
    unsupported.writeUInt16LE(99, start + 10);
    expect(() => readXlsxZip(unsupported)).toThrow("Unsupported XLSX compression");
    const oversizedEntry = Buffer.from(baseline);
    oversizedEntry.writeUInt32LE(10_000_001, start + 20);
    expect(() => readXlsxZip(oversizedEntry)).toThrow("Invalid XLSX entry");
    const badChecksum = Buffer.from(baseline);
    badChecksum.writeUInt32LE(badChecksum.readUInt32LE(start + 16) ^ 1, start + 16);
    expect(() => readXlsxZip(badChecksum)).toThrow("Invalid XLSX checksum");
  });
});
