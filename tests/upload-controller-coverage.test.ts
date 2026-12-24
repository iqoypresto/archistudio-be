import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { UploadController } from "../src/shared/uploads/upload.controller.js";
import { UploadService } from "../src/shared/uploads/upload.service.js";

const actor: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const id = "8a33ed2e-9f4a-4cf0-ae75-20d47b57ed5d";

function request(input: { body?: unknown; params?: Record<string, unknown>; user?: AuthenticatedUser; contentRange?: string }): Request {
  return {
    body: input.body,
    params: input.params ?? {},
    user: input.user,
    header: vi.fn((name: string) => name === "content-range" ? input.contentRange : undefined),
  } as unknown as Request;
}

function response(): { res: Response; status: ReturnType<typeof vi.fn>; json: ReturnType<typeof vi.fn> } {
  const status = vi.fn().mockReturnThis();
  const json = vi.fn().mockReturnThis();
  return { res: { status, json } as unknown as Response, status, json };
}

afterEach(() => vi.restoreAllMocks());

describe("UploadController", () => {
  it("parses all three session shapes and returns created receipts", async () => {
    const create = vi.spyOn(UploadService, "createSession").mockResolvedValue({ uploadSessionId: id } as never);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(undefined as never);
    const file = { fileName: "proof.pdf", contentType: "application/pdf", fileSizeBytes: 100 };
    const bodies = [
      { reportSessionId: id, areaId: id, reportDate: "2026-12-22", file },
      { purpose: "site-manager-report-photo", areaId: id, reportId: id, file },
      { purpose: "payment-proof", payeeId: id, file },
    ];

    for (const body of bodies) {
      await UploadController.createSession(request({ body, user: actor }), response().res);
    }

    expect(create).toHaveBeenCalledTimes(3);
    expect(create.mock.calls.map(([body]) => body)).toMatchObject([
      { reportSessionId: id },
      { purpose: "site-manager-report-photo", areaId: id },
      { purpose: "payment-proof", payeeId: id },
    ]);
    expect(created).toHaveBeenCalledTimes(3);
  });

  it("rejects invalid session bodies and requests without an authenticated user", async () => {
    await expect(UploadController.createSession(request({ body: { purpose: "bad" }, user: actor }), response().res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(UploadController.createSession(request({
      body: { purpose: "payment-proof", payeeId: id, file: { fileName: "proof.pdf", contentType: "application/pdf", fileSizeBytes: 10 } },
    }), response().res))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    await expect(UploadController.getStatus(request({ params: { uploadSessionId: id } }), response().res))
      .rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
  });

  it("validates chunk parameters and raw bytes before forwarding chunk data", async () => {
    const upload = vi.spyOn(UploadService, "uploadChunk").mockResolvedValue({ nextOffsetBytes: 10 } as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(undefined as never);
    await expect(UploadController.uploadChunk(request({ params: { uploadSessionId: id }, body: "not bytes", user: actor }), response().res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });
    await expect(UploadController.uploadChunk(request({ params: { uploadSessionId: "bad" }, body: Buffer.from("x"), user: actor }), response().res))
      .rejects.toMatchObject({ code: "VALIDATION_ERROR" });

    const res = response();
    const bytes = Buffer.from("chunk");
    await UploadController.uploadChunk(request({ params: { uploadSessionId: id }, body: bytes, user: actor, contentRange: "bytes 0-4/5" }), res.res);
    expect(upload).toHaveBeenCalledWith(id, actor, "bytes 0-4/5", bytes);
    expect(ok).toHaveBeenCalledTimes(1);
  });

  it("forwards status, completion, and cancellation requests", async () => {
    const getStatus = vi.spyOn(UploadService, "getStatus").mockResolvedValue({ status: "ACTIVE" } as never);
    const complete = vi.spyOn(UploadService, "complete").mockResolvedValue({ status: "COMPLETED" } as never);
    const cancel = vi.spyOn(UploadService, "cancel").mockResolvedValue(undefined);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(undefined as never);
    const req = () => request({ params: { uploadSessionId: id }, user: actor });

    await UploadController.getStatus(req(), response().res);
    await UploadController.complete(req(), response().res);
    await UploadController.cancel(req(), response().res);

    expect(getStatus).toHaveBeenCalledWith(id, actor);
    expect(complete).toHaveBeenCalledWith(id, actor);
    expect(cancel).toHaveBeenCalledWith(id, actor);
    expect(ok).toHaveBeenLastCalledWith(expect.anything(), expect.any(String), { cancelled: true });
  });
});
