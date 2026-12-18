import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { PayeeType, ProjectStatus, Role } from "@prisma/client";
import { afterEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { buildPaymentProofFileName } from "../src/shared/uploads/payment-proof-file-name.js";
import { UploadRepository } from "../src/shared/uploads/upload.repository.js";
import { UploadSessionRepository } from "../src/shared/uploads/upload-session.repository.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { mockStorageReady } from "./helpers/storage-ready.fixture.js";

const mockProjectFindFirst = vi.hoisted(() => vi.fn());
vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: { project: { findFirst: mockProjectFindFirst } },
}));
vi.mock("../src/shared/uploads/upload-init.service.js", () => ({
  initializeDriveSession: vi.fn().mockResolvedValue(undefined),
}));

const PAYEE_ID = "11111111-1111-4111-8111-111111111111";
const FILE_ID = "22222222-2222-4222-8222-222222222222";

interface ApiEnvelope<T = unknown> {
  success: boolean;
  data?: T;
  error?: { code: string; message: string };
}

function ownerHeader() {
  const token = signAccessToken({
    sid: "a".repeat(64),
    sub: "owner-1",
    role: Role.OWNER,
    username: "owner",
    name: "Owner",
    jobTitle: "Owner",
  });
  return { Cookie: `${AUTH_COOKIES.access}=${token}` };
}

describe("CR-06.3 — Template Nama File Bukti Pembayaran & Upload Guard", () => {
  afterEach(() => {
    vi.restoreAllMocks();
    mockProjectFindFirst.mockReset();
  });

  it("membentuk nama manusiawi dengan tanggal unggah WIB, jenis penerima, ekstensi dan suffix", () => {
    // 2026-12-16 17:30 UTC === 2026-12-17 00:30 WIB (Asia/Jakarta)
    const wibNextDay = new Date("2026-12-16T17:30:00.000Z");

    const agentFile = buildPaymentProofFileName({
      payeeType: PayeeType.AGENT,
      payeeName: "Budi Santoso",
      contentType: "image/jpeg",
      now: wibNextDay,
    });
    expect(agentFile).toMatch(/^Bukti Bayar - Agent - Budi Santoso - Unggah 17 Des 2026 - [0-9A-F]{6}\.jpg$/);

    const freelanceFile = buildPaymentProofFileName({
      payeeType: PayeeType.FREELANCE,
      payeeName: "CV. Karya & Màndiri — Interior Design Studio",
      contentType: "image/png",
      now: wibNextDay,
    });
    expect(freelanceFile).toMatch(/^Bukti Bayar - Freelance - CV\. Karya & Màndiri — Interior Design Studio - Unggah 17 Des 2026 - [0-9A-F]{6}\.png$/);

    const trimmedHyphenFile = buildPaymentProofFileName({
      payeeType: PayeeType.FREELANCE,
      payeeName: "PT Karya Mandiri Utamas - Baru",
      contentType: "image/png",
      now: wibNextDay,
    });
    expect(trimmedHyphenFile).toMatch(/^Bukti Bayar - Freelance - PT Karya Mandiri Utamas - Baru - Unggah 17 Des 2026 - [0-9A-F]{6}\.png$/);

    const fallbackFile = buildPaymentProofFileName({
      payeeType: PayeeType.AGENT,
      payeeName: "!!!   ---",
      contentType: "image/jpeg",
      now: wibNextDay,
    });
    expect(fallbackFile).toMatch(/^Bukti Bayar - Agent - Penerima - Unggah 17 Des 2026 - [0-9A-F]{6}\.jpg$/);
  });

  it("POST /api/v1/uploads/sessions (payment-proof) mengabaikan nama file klien dan memakai nama server", async () => {
    mockStorageReady();
    vi.spyOn(UploadRepository, "findPayeeForUpload").mockResolvedValue({
      id: PAYEE_ID,
      type: PayeeType.FREELANCE,
      name: "CV Karya Mandiri",
    });
    const createSpy = vi.spyOn(UploadSessionRepository, "create").mockImplementation(async (input) => ({
      storedFile: { id: FILE_ID, fileName: input.fileName },
      uploadSession: { id: "us-pay-1", expiresAt: new Date(Date.now() + 3_600_000), sessionUriCiphertext: null },
    }) as never);

    const res = await invokeApp<ApiEnvelope<{ storedFileId: string; fileName: string }>>(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: ownerHeader(),
      body: {
        purpose: "payment-proof",
        payeeId: PAYEE_ID,
        file: { fileName: "IMG_9999_random.png", contentType: "image/png", fileSizeBytes: 350_000 },
      },
    });

    expect(res.status).toBe(201);
    expect(res.body.data?.fileName).toMatch(/^Bukti Bayar - Freelance - CV Karya Mandiri - Unggah \d{1,2} [A-Za-z]{3} \d{4} - [0-9A-F]{6}\.png$/);
    expect(createSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        fileName: res.body.data?.fileName,
      }),
    );
  });

  it("menolak upload payment-proof dengan 404 jika payee tidak ditemukan", async () => {
    vi.spyOn(UploadRepository, "findPayeeForUpload").mockResolvedValue(null);
    const res = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: "/api/v1/uploads/sessions",
      headers: ownerHeader(),
      body: {
        purpose: "payment-proof",
        payeeId: PAYEE_ID,
        file: { fileName: "bukti.jpg", contentType: "image/jpeg", fileSizeBytes: 120_000 },
      },
    });
    expect(res.status).toBe(404);
    expect(res.body.error?.code).toBe("RESOURCE_NOT_FOUND");
  });

  it("UploadRepository.projectAcceptsFiles menolak project SELESAI dengan 422 PROJECT_ALREADY_COMPLETED", async () => {
    mockProjectFindFirst.mockResolvedValue({ id: "proj-1", status: ProjectStatus.SELESAI });
    await expect(UploadRepository.projectAcceptsFiles("proj-1")).rejects.toMatchObject({
      code: "PROJECT_ALREADY_COMPLETED",
      statusCode: 422,
    });

    mockProjectFindFirst.mockResolvedValue({ id: "proj-2", status: ProjectStatus.BERJALAN });
    await expect(UploadRepository.projectAcceptsFiles("proj-2")).resolves.toBe(true);
  });
});
