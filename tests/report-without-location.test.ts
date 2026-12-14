import { describe, expect, it } from "vitest";
import { ReportValidation } from "../src/shared/reporting/report.validation.js";
import { mapReportDetail } from "../src/shared/reporting/report.helper.js";
import { makeReportRecord } from "./helpers/report-fixture.helper.js";

describe("Laporan harian tidak mempunyai lokasi pekerjaan sendiri", () => {
  it("respons detail tidak mengirim lokasi meskipun record lama memilikinya", () => {
    const record = { ...makeReportRecord(), locationText: "Lokasi lama" };
    expect(mapReportDetail(record)).not.toHaveProperty("locationText");
  });
  it("validasi kirim membuang properti lokasi dari klien lama", () => {
    const result = ReportValidation.BODY.submitNew.parse({ sessionId: "11111111-1111-4111-8111-111111111111",
      areaId: "22222222-2222-4222-8222-222222222222", reportDate: "2026-12-13", reportType: "NO_WORK",
      noWorkReason: "Hujan lebat", locationText: "Properti yang sudah dihapus",
      photos: [{ storedFileId: "33333333-3333-4333-8333-333333333333", sortOrder: 0 }] });
    expect(result).not.toHaveProperty("locationText");
  });
});
