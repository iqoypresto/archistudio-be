import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";
import sharp from "sharp";
import { Prisma } from "@prisma/client";
import { normalizeImage } from "../src/core/storage/image-normalizer.js";
import { renderPdf } from "../src/core/pdf/pdf-renderer.js";
import { retryTransaction } from "../src/core/database/transaction-retry.js";
import { ReportValidation } from "../src/shared/reporting/report.validation.js";
import { assertFileAllowed } from "../src/shared/uploads/upload-file.policy.js";

describe("Upload hardening — gambar nyata, kuota baru dan retry", () => {
  it("menghasilkan JPEG ter-decode, mengecilkan dimensi dan dapat dirender menjadi PDF", async () => {
    const input = await sharp({ create: { width: 2000, height: 1000, channels: 4, background: "#ff000080" } }).png().toBuffer();
    const bytes = await normalizeImage(input, "image/png");
    const meta = await sharp(bytes).metadata();
    expect(meta.format).toBe("jpeg"); expect(meta.width).toBe(1600); expect(meta.height).toBe(800);
    const pdf = await renderPdf({ content: [{ image: `data:image/jpeg;base64,${bytes.toString("base64")}`, width: 100 }], defaultStyle: { font: "Roboto" } }, AbortSignal.timeout(15_000));
    expect(pdf.subarray(0, 4).toString()).toBe("%PDF");
  }, 20_000);

  it("HEIC nyata dinormalisasi menjadi JPEG yang dapat dibaca", async () => {
    const source = readFileSync("tests/fixtures/example.heic");
    const bytes = await normalizeImage(source, "image/heic");
    const meta = await sharp(bytes).metadata();
    expect(meta.format).toBe("jpeg"); expect(meta.width).toBe(1280); expect(meta.height).toBe(854);
    expect(bytes.length).toBeLessThanOrEqual(1024 * 1024);
  }, 20_000);

  it("menolak signature JPEG palsu dan format yang tidak sesuai isi", async () => {
    await expect(normalizeImage(Buffer.from([255, 216, 255]), "image/jpeg")).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });
    const png = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } }).png().toBuffer();
    await expect(normalizeImage(png, "image/jpeg")).rejects.toMatchObject({ code: "UNSUPPORTED_FILE_TYPE" });
  });

  it("WebP historis dapat dinormalisasi tetapi upload REPORT_PHOTO WebP baru ditolak", async () => {
    const webp = await sharp({ create: { width: 2, height: 2, channels: 3, background: "white" } }).webp().toBuffer();
    expect((await sharp(await normalizeImage(webp, "image/webp")).metadata()).format).toBe("jpeg");
    expect(() => assertFileAllowed({ contentType: "image/webp", fileSizeBytes: 100 }, "REPORT_PHOTO")).toThrow();
    expect(() => assertFileAllowed({ contentType: "image/heic", fileSizeBytes: 100 }, "REPORT_PHOTO")).not.toThrow();
    expect(() => assertFileAllowed({ contentType: "application/pdf", fileSizeBytes: 100 }, "COMMS_ATTACHMENT")).not.toThrow();
  });

  it("retry hanya P2034, maksimal tiga percobaan", async () => {
    const conflict = new Prisma.PrismaClientKnownRequestError("conflict", { code: "P2034", clientVersion: "6" });
    const temporary = vi.fn().mockRejectedValueOnce(conflict).mockResolvedValue("committed");
    expect(await retryTransaction(temporary)).toBe("committed"); expect(temporary).toHaveBeenCalledTimes(2);
    const terminal = vi.fn().mockRejectedValue(new Error("not retryable"));
    await expect(retryTransaction(terminal)).rejects.toThrow("not retryable"); expect(terminal).toHaveBeenCalledTimes(1);
    const exhausted = vi.fn().mockRejectedValue(conflict);
    await expect(retryTransaction(exhausted)).rejects.toBe(conflict); expect(exhausted).toHaveBeenCalledTimes(3);
  });

  it("15 foto diterima, 16 dan ID/urutan duplikat ditolak", () => {
    const photos = Array.from({ length: 15 }, (_, index) => ({ storedFileId: `11111111-1111-4111-8111-${String(index).padStart(12, "0")}`, sortOrder: index }));
    const body = { sessionId: crypto.randomUUID(), areaId: crypto.randomUUID(), reportDate: "2026-12-09", reportType: "WORK", photos };
    expect(ReportValidation.BODY.submitNew.safeParse(body).success).toBe(true);
    expect(ReportValidation.BODY.submitNew.safeParse({ ...body, photos: [...photos, photos[0]] }).success).toBe(false);
    expect(ReportValidation.BODY.submitNew.safeParse({ ...body, photos: [photos[0], photos[0]] }).success).toBe(false);
  });
});
