import { describe, expect, it } from "vitest";
import { siteManagerReportBlocks, siteManagerReportText } from "../src/shared/site-manager-reports/site-manager-report-text.js";
import { SiteManagerReportValidation } from "../src/shared/site-manager-reports/site-manager-report.validation.js";
const id = "11111111-1111-4111-8111-111111111111";
const base = { reportId: id, sessionId: id, areaId: id, bodyBlocks: [{ type: "paragraph", text: "Keterangan\nBaris kedua" }], photos: [{ storedFileId: id, position: 0 }] };
describe("SM restored block contract and optional captions", () => {
  it("accepts optional/empty/null captions for both weekly and urgent reports", () => {
    for (const caption of [undefined, "", " ", null]) {
      expect(SiteManagerReportValidation.BODY.weekly.parse({ ...base, weekStart: "2026-12-07", photos: [{ ...base.photos[0], caption }] }).photos[0]?.caption).toBe("");
      expect(SiteManagerReportValidation.BODY.urgent.parse({ ...base, eventDate: "2026-12-12", photos: [{ ...base.photos[0], caption }] }).photos[0]?.caption).toBe("");
    }
  });
  it("keeps text, photo-count, position and caption-length limits", () => {
    expect(SiteManagerReportValidation.BODY.weekly.safeParse({ ...base, weekStart: "2026-12-07" }).success).toBe(true);
    expect(SiteManagerReportValidation.BODY.weekly.safeParse({ ...base, weekStart: "2026-12-07", photos: [] }).success).toBe(false);
    expect(SiteManagerReportValidation.BODY.weekly.safeParse({ ...base, weekStart: "2026-12-07", photos: [{ storedFileId: id, position: 0, caption: "x".repeat(501) }] }).success).toBe(false);
    expect(SiteManagerReportValidation.BODY.weekly.safeParse({ ...base, weekStart: "2026-12-07", bodyBlocks: [{ type: "paragraph", text: " " }] }).success).toBe(false);
  });
  it("reads blocks and scalar records produced by the reverted editor without data loss", () => {
    expect(siteManagerReportText([{ type: "paragraph", text: "A\nB" }, { type: "bullet", text: "C" }])).toBe("A\nB\n\n- C");
    expect(siteManagerReportBlocks("A\n- B")).toEqual([{ type: "paragraph", text: "A\n- B" }]);
    expect(siteManagerReportBlocks(base.bodyBlocks)).toEqual(base.bodyBlocks);
  });
});
