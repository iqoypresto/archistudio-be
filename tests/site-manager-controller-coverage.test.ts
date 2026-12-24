import { Role } from "@prisma/client";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import type { AuthenticatedUser } from "../src/core/security/express.js";

vi.mock("../src/workspaces/fields/site-manager/reports/site-manager-report.service.js", () => ({
  SiteManagerReportService: { obligations: vi.fn(), list: vi.fn(), createWeekly: vi.fn(), createUrgent: vi.fn(), detail: vi.fn() },
}));
vi.mock("../src/workspaces/fields/site-manager/reports/site-manager-context.service.js", () => ({
  ManagerContextService: { form: vi.fn(), initialize: vi.fn(), status: vi.fn(), cancel: vi.fn() },
}));
vi.mock("../src/shared/site-manager-reports/site-manager-pdf.service.js", () => ({
  SiteManagerPdfService: { generate: vi.fn() },
}));

import { SiteManagerReportService } from "../src/workspaces/fields/site-manager/reports/site-manager-report.service.js";
import { ManagerContextService } from "../src/workspaces/fields/site-manager/reports/site-manager-context.service.js";
import { SiteManagerPdfService } from "../src/shared/site-manager-reports/site-manager-pdf.service.js";
import { SiteManagerReportController } from "../src/workspaces/fields/site-manager/reports/site-manager-report.controller.js";
import { ManagerContextController } from "../src/workspaces/fields/site-manager/reports/site-manager-context.controller.js";
import { SiteManagerPdfController } from "../src/shared/site-manager-reports/site-manager-pdf.controller.js";

const uid = "11111111-1111-4111-8111-111111111111";
const manager: AuthenticatedUser = { id: "sm-1", role: Role.SITE_MANAGER, name: "Budi", username: "budi", jobTitle: "SM" };
function response(destroyed = false) {
  const res = { status: vi.fn(), json: vi.fn(), set: vi.fn(), end: vi.fn(), once: vi.fn(), off: vi.fn(), destroyed };
  res.status.mockReturnValue(res);
  res.set.mockReturnValue(res);
  return res;
}
function request(values: Record<string, unknown> = {}) { return values as unknown as Request; }

beforeEach(() => vi.resetAllMocks());

describe("Site Manager report controllers", () => {
  it("serves obligations, paginated history, weekly/urgent creation, and detail", async () => {
    const res = response();
    vi.mocked(SiteManagerReportService.obligations).mockResolvedValue({ items: [], meta: {} } as never);
    await SiteManagerReportController.obligations(request({ user: manager, query: { page: "1" } }), res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(200);

    vi.mocked(SiteManagerReportService.list).mockResolvedValue({ data: [], meta: { page: 1 } } as never);
    await SiteManagerReportController.list(request({ user: manager, query: { page: "1", pageSize: "20" } }), res as unknown as Response);
    expect(SiteManagerReportService.list).toHaveBeenCalledWith(manager, 1, 20, expect.objectContaining({ page: 1, pageSize: 20 }));

    const body = { reportId: uid, sessionId: uid, areaId: uid, weekStart: "2026-12-07", bodyBlocks: [{ type: "paragraph", text: "Catatan" }], photos: [{ storedFileId: uid, caption: "Foto", position: 0 }] };
    vi.mocked(SiteManagerReportService.createWeekly).mockResolvedValue({ id: uid } as never);
    await SiteManagerReportController.createWeekly(request({ user: manager, body }), res as unknown as Response);
    expect(res.status).toHaveBeenCalledWith(201);

    vi.mocked(SiteManagerReportService.createUrgent).mockResolvedValue({ id: uid } as never);
    await SiteManagerReportController.createUrgent(request({ user: manager, body: { ...body, weekStart: undefined, eventDate: "2026-12-09" } }), res as unknown as Response);
    expect(SiteManagerReportService.createUrgent).toHaveBeenCalledWith(manager, expect.objectContaining({ eventDate: "2026-12-09" }));

    vi.mocked(SiteManagerReportService.detail).mockResolvedValue({ id: uid } as never);
    await SiteManagerReportController.detail(request({ user: manager, params: { reportId: uid } }), res as unknown as Response);
    expect(SiteManagerReportService.detail).toHaveBeenCalledWith(manager, uid);
  });

  it("rejects unauthenticated report reads and invalid report queries before service calls", async () => {
    await expect(SiteManagerReportController.obligations(request({ query: {} }), response() as unknown as Response))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(SiteManagerReportController.list(request({ user: manager, query: { dateFrom: "2026-12-10", dateTo: "2026-12-01" } }), response() as unknown as Response))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(SiteManagerReportService.list).not.toHaveBeenCalled();
  });

  it("serves context form, session initialization, status, and cancellation", async () => {
    const res = response();
    vi.mocked(ManagerContextService.form).mockResolvedValue({ canCreate: true } as never);
    await ManagerContextController.form(request({ user: manager, query: { areaId: uid, type: "URGENT", eventDate: "2026-12-09" } }), res as unknown as Response);
    vi.mocked(ManagerContextService.initialize).mockResolvedValue({ sessionId: uid } as never);
    await ManagerContextController.initialize(request({ user: manager, body: { reportId: uid, areaId: uid, type: "WEEKLY", weekStart: "2026-12-07" } }), res as unknown as Response);
    vi.mocked(ManagerContextService.status).mockResolvedValue({ status: "OPEN" } as never);
    await ManagerContextController.status(request({ user: manager, params: { sessionId: uid } }), res as unknown as Response);
    vi.mocked(ManagerContextService.cancel).mockResolvedValue({ cancelled: true } as never);
    await ManagerContextController.cancel(request({ user: manager, params: { sessionId: uid } }), res as unknown as Response);
    expect(res.status.mock.calls.map(call => call[0])).toEqual([200, 201, 200, 200]);
  });

  it("rejects unauthenticated or invalid context requests before service calls", async () => {
    await expect(ManagerContextController.form(request({ query: {} }), response() as unknown as Response))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(ManagerContextController.status(request({ user: manager, params: { sessionId: "bad" } }), response() as unknown as Response))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(ManagerContextService.status).not.toHaveBeenCalled();
  });

  it("downloads a PDF, aborts on disconnect, skips destroyed responses, and unregisters listeners on failure", async () => {
    let close: (() => void) | undefined;
    const ok = response();
    ok.once.mockImplementation((_event, handler) => { close = handler as () => void; return ok; });
    let signal: AbortSignal | undefined;
    vi.mocked(SiteManagerPdfService.generate).mockImplementation(async (_user, _id, requestSignal) => {
      signal = requestSignal;
      return { filename: "report.pdf", buffer: Buffer.from("pdf") };
    });
    await SiteManagerPdfController.download(request({ user: manager, params: { reportId: uid } }), ok as unknown as Response);
    expect(ok.set).toHaveBeenCalledWith(expect.objectContaining({ "Content-Type": "application/pdf", "Content-Length": "3" }));
    expect(ok.end).toHaveBeenCalledWith(Buffer.from("pdf"));
    close?.();
    expect(signal?.aborted).toBe(true);
    expect(ok.off).toHaveBeenCalledWith("close", close);

    const destroyed = response(true);
    await SiteManagerPdfController.download(request({ user: manager, params: { reportId: uid } }), destroyed as unknown as Response);
    expect(destroyed.end).not.toHaveBeenCalled();
    vi.mocked(SiteManagerPdfService.generate).mockRejectedValueOnce(new Error("render failed"));
    const failed = response();
    await expect(SiteManagerPdfController.download(request({ user: manager, params: { reportId: uid } }), failed as unknown as Response)).rejects.toThrow("render failed");
    expect(failed.off).toHaveBeenCalledTimes(1);
  });

  it("rejects unauthenticated or invalid PDF requests before generating the document", async () => {
    await expect(SiteManagerPdfController.download(request({ params: { reportId: uid } }), response() as unknown as Response))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(SiteManagerPdfController.download(request({ user: manager, params: { reportId: "bad" } }), response() as unknown as Response))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    expect(SiteManagerPdfService.generate).not.toHaveBeenCalled();
  });
});
