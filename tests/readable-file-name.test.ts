import { describe, expect, it } from "vitest";
import { buildContextFileName, namedFile, readableDate, sanitizeLabel } from "../src/shared/uploads/upload-file-name.helper.js";
import { attachmentDisposition } from "../src/core/http/content-disposition.js";

describe("Readable labels remain safe and correctly typed", () => {
  it.each(["DRAWING", "PROJECT_DOCUMENT", "COMMS_ATTACHMENT", "EXPENSE_PROOF"] as const)("labels %s with a project, original description and suffix", purpose => {
    const name = buildContextFileName(purpose, { projectCode: "AS-001", documentType: "Invoice", expenseDate: "2026-12-18" },
      { fileName: "nota material.pdf", contentType: "application/pdf" }, new Date(), "A7B2C3");
    expect(name).toContain("AS-001"); expect(name).toContain("nota material"); expect(name).toMatch(/ - A7B2C3\.pdf$/);
  });
  it("keeps document extensions instead of assigning jpg", () => {
    const name = buildContextFileName("PROJECT_DOCUMENT", { projectCode: "P", documentType: "BAST" },
      { fileName: "serah terima.docx", contentType: "application/vnd.openxmlformats-officedocument.wordprocessingml.document" });
    expect(name).toMatch(/^P - BAST - serah terima - [A-F0-9]{6}\.docx$/);
  });
  it("sanitizes reserved/control characters, retains Unicode and caps the complete filename", () => {
    expect(sanitizeLabel("CON")).toBe("File CON");
    expect(sanitizeLabel("Gedung/Élégan\\A\u0000: ?")).toBe("Gedung Élégan A");
    const name = namedFile(["É".repeat(300)], "xlsx", "A7B2C3");
    expect([...name].length).toBeLessThanOrEqual(160); expect(name).toMatch(/ - A7B2C3\.xlsx$/);
  });
  it("formats business date without browser locale", () => { expect(readableDate("2026-12-18")).toBe("18 Des 2026"); });
  it("encodes non-ASCII and CRLF safely in a download header", () => {
    const header = attachmentDisposition('Étage\r\n".pdf');
    expect(header).not.toContain("\r"); expect(header).not.toContain("\n"); expect(header).toContain("filename*=UTF-8''%C3%89tage");
  });
});
