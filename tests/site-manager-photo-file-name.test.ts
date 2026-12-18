import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import { UploadService } from "../src/shared/uploads/upload.service.js";
import { UploadValidation } from "../src/shared/uploads/upload.validation.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import { SiteManagerSessionRepository } from "../src/shared/site-manager-reports/site-manager-session.repository.js";
import { ReportUploadSessionService } from "../src/shared/reporting/report-upload-session.service.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { AREA_ID, SESSION_ID, STORED_FILE_ID, mockArea } from "./helpers/upload-target.fixture.js";
import { mockStorageReady } from "./helpers/storage-ready.fixture.js";
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const user = { id: "sm-1", role: Role.SITE_MANAGER } as AuthenticatedUser;
const file = { fileName: "IMG_original.png", contentType: "image/png", fileSizeBytes: 1000 };
const body = { purpose: "site-manager-report-photo" as const, areaId: AREA_ID, reportId: SESSION_ID, photoOrder: 3, file };
function reserve() {
  mockStorageReady();
  return vi.spyOn(UploadSessionRepository, "create").mockImplementation(async input => ({
    storedFile: { id: STORED_FILE_ID, fileName: input.fileName },
    uploadSession: { id: SESSION_ID, expiresAt: new Date("2026-12-15"), sessionUriCiphertext: "initialized" },
  }) as never);
}
function session(type: "WEEKLY" | "URGENT") {
  return vi.spyOn(SiteManagerSessionRepository, "assertUpload").mockResolvedValue({
    type, weekStart: type === "WEEKLY" ? new Date("2026-12-07") : null,
    eventDate: type === "URGENT" ? new Date("2026-12-14") : null,
  } as never);
}
afterEach(() => vi.restoreAllMocks());
describe("SM photo names use validated session context", () => {
  it.each([["WEEKLY", "Minggu 7 Des 2026", "Laporan SM"], ["URGENT", "14 Des 2026", "Laporan SM Mendesak"]] as const)("names %s photos from server date and area", async (type, date, label) => {
    const area = mockArea("sm-1"); const checked = session(type); const reservation = reserve();
    const result = await UploadService.createSession(body, user);
    expect(result.fileName).toMatch(new RegExp(`^${date} - VLA01 - Area QA-AREA - ${label} - Foto 03 - [A-F0-9]{6}\\.png$`));
    expect(reservation.mock.calls[0]?.[0]).toMatchObject({ fileName: result.fileName, purpose: "SITE_MANAGER_REPORT_PHOTO", targetId: SESSION_ID });
    expect(area).toHaveBeenCalledTimes(1); expect(checked).toHaveBeenCalledTimes(1);
    expect(checked).toHaveBeenCalledWith(SESSION_ID, user.id, AREA_ID);
  });
  it("assigns distinct names to new replacement attempts at the same photo position", async () => {
    mockArea("sm-1"); session("URGENT"); reserve();
    const first = await UploadService.createSession(body, user);
    const replacement = await UploadService.createSession({ ...body, file: { ...file, fileName: "replacement.png" } }, user);
    expect(first.fileName).not.toBe(replacement.fileName);
    expect(replacement.fileName).toMatch(/^14 Des 2026 - VLA01 - Area QA-AREA - Laporan SM Mendesak - Foto 03 - [A-F0-9]{6}\.png$/);
  });
  it("accepts photo positions 1-20, rejects invalid positions, and supports older clients", async () => {
    const schema = UploadValidation.BODY.fieldAttachmentSession;
    for (const photoOrder of [1, 20]) expect(schema.safeParse({ ...body, photoOrder }).success).toBe(true);
    for (const photoOrder of [0, 21, 1.5]) expect(schema.safeParse({ ...body, photoOrder }).success).toBe(false);
    mockArea("sm-1"); session("WEEKLY"); reserve();
    const parsed = schema.parse({ ...body, photoOrder: undefined });
    const result = await UploadService.createSession(parsed, user);
    expect(result.fileName).toContain(" - Foto 01 - ");
  });
  it("does not accept Supervisor through the SM upload target", async () => {
    mockArea("sup-1"); const checked = session("WEEKLY");
    await expect(UploadService.createSession(body, { ...user, role: Role.SUPERVISOR })).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(checked).not.toHaveBeenCalled();
  });
  it("preserves Supervisor photo naming and its original target", async () => {
    mockArea("sup-1"); reserve();
    vi.spyOn(ReportUploadSessionService, "assertCanSign").mockResolvedValue(undefined as never);
    vi.spyOn(UploadRepository, "countReportSessionPhotos").mockResolvedValue(0);
    const result = await UploadService.createSession({ areaId: AREA_ID, reportSessionId: SESSION_ID, reportDate: "2026-11-16", photoOrder: 2, file }, { ...user, id: "sup-1", role: Role.SUPERVISOR });
    expect(result.fileName).toMatch(/^16 Nov 2026 - VLA01 - Area QA-AREA - Laporan SPV - Foto 02 - [A-F0-9]{6}\.png$/);
  });
});
