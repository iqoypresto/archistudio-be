import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { Request, Response } from "express";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { SupervisorReportPdfService } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report-pdf.service.js";
import { SupervisorReportPdfController } from "../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report-pdf.controller.js";

vi.mock("../src/workspaces/fields/site-manager/supervisor-reports/supervisor-report-pdf.service.js", () => ({
  SupervisorReportPdfService: { generate: vi.fn() },
}));

const user: AuthenticatedUser = {
  id: "sm-1", role: Role.SITE_MANAGER, username: "sm", name: "Manager", jobTitle: "Site Manager",
};
const reportId = "11111111-1111-4111-8111-111111111111";

function response(destroyed = false) {
  const res = { destroyed, once: vi.fn(), off: vi.fn(), set: vi.fn(), end: vi.fn() };
  res.set.mockReturnValue(res);
  res.end.mockReturnValue(res);
  return res;
}

const request = (authenticatedUser: AuthenticatedUser | undefined, id: string) =>
  ({ user: authenticatedUser, params: { id } }) as unknown as Request;

beforeEach(() => vi.resetAllMocks());
afterEach(() => vi.restoreAllMocks());

describe("SupervisorReportPdfController.download", () => {
  it("streams the generated PDF, aborts on disconnect, and unregisters the listener", async () => {
    const res = response();
    let close: (() => void) | undefined;
    let signal: AbortSignal | undefined;
    res.once.mockImplementation((_event, handler) => { close = handler as () => void; return res; });
    const buffer = Buffer.from("%PDF-test");
    vi.mocked(SupervisorReportPdfService.generate).mockImplementation(async (_user, _id, requestSignal) => {
      signal = requestSignal;
      return { filename: "report.pdf", buffer };
    });

    await SupervisorReportPdfController.download(request(user, reportId), res as unknown as Response);
    expect(SupervisorReportPdfService.generate).toHaveBeenCalledWith(user, reportId, expect.any(AbortSignal));
    expect(res.set).toHaveBeenCalledWith({
      "Content-Type": "application/pdf", "Cache-Control": "private, no-store",
      "Content-Disposition": 'attachment; filename="report.pdf"', "Content-Length": String(buffer.length),
    });
    expect(res.end).toHaveBeenCalledWith(buffer);
    close?.();
    expect(signal?.aborted).toBe(true);
    expect(res.off).toHaveBeenCalledWith("close", close);
  });

  it("skips response writes after disconnect and unregisters listener when generation fails", async () => {
    const destroyed = response(true);
    vi.mocked(SupervisorReportPdfService.generate).mockResolvedValue({ filename: "report.pdf", buffer: Buffer.from("pdf") });
    await SupervisorReportPdfController.download(request(user, reportId), destroyed as unknown as Response);
    expect(destroyed.set).not.toHaveBeenCalled();
    expect(destroyed.end).not.toHaveBeenCalled();
    expect(destroyed.off).toHaveBeenCalledOnce();

    const failureResponse = response();
    vi.mocked(SupervisorReportPdfService.generate).mockRejectedValueOnce(new Error("render failed"));
    await expect(SupervisorReportPdfController.download(request(user, reportId), failureResponse as unknown as Response))
      .rejects.toThrow("render failed");
    expect(failureResponse.off).toHaveBeenCalledOnce();
  });

  it("rejects authentication and invalid ids before generating a PDF", async () => {
    await expect(SupervisorReportPdfController.download(request(undefined, reportId), response() as unknown as Response))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(SupervisorReportPdfController.download(request(user, "invalid"), response() as unknown as Response))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(SupervisorReportPdfService.generate).not.toHaveBeenCalled();
  });
});
