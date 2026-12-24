import { beforeEach, describe, expect, it, vi } from "vitest";

const pdfmake = vi.hoisted(() => ({
  createPdf: vi.fn(),
  setFonts: vi.fn(),
  setUrlAccessPolicy: vi.fn(),
  setLocalAccessPolicy: vi.fn(),
}));

vi.mock("pdfmake", () => ({ default: pdfmake }));
vi.mock("pdfmake/fonts/Roboto.js", () => ({
  default: { Roboto: { normal: "fonts/roboto.ttf", bold: null, italics: 7 } },
}));

describe("loadPdfMake", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("memuat runtime satu kali dan membatasi akses URL/local file ke font yang diizinkan", async () => {
    const { loadPdfMake } = await import("../src/core/pdf/pdfmake.loader.js");
    const first = loadPdfMake();
    const second = loadPdfMake();
    const runtime = await first;

    expect(second).toBe(first);
    expect(runtime.createPdf).toBe(pdfmake.createPdf);
    expect(pdfmake.setFonts).toHaveBeenCalledWith({ Roboto: { normal: "fonts/roboto.ttf", bold: null, italics: 7 } });

    const urlPolicy = pdfmake.setUrlAccessPolicy.mock.calls[0]?.[0];
    const localPolicy = pdfmake.setLocalAccessPolicy.mock.calls[0]?.[0];
    expect(urlPolicy?.("https://example.com/font.ttf")).toBe(false);
    expect(localPolicy?.("fonts/roboto.ttf")).toBe(true);
    expect(localPolicy?.("/tmp/user-font.ttf")).toBe(false);
  });

  it("menangani koleksi Roboto yang tidak ada tanpa mengizinkan file lokal", async () => {
    vi.doMock("pdfmake/fonts/Roboto.js", () => ({ default: {} }));
    vi.resetModules();
    const { loadPdfMake } = await import("../src/core/pdf/pdfmake.loader.js");
    await loadPdfMake();

    const localPolicy = pdfmake.setLocalAccessPolicy.mock.calls[0]?.[0];
    expect(localPolicy?.("fonts/roboto.ttf")).toBe(false);
  });
});
