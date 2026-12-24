import type { Request, Response } from "express";
import { afterEach, describe, expect, it, vi } from "vitest";
import { PayeeType, PaymentStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { ResponseHelper } from "../src/core/http/response.helper.js";
import { PaymentController } from "../src/workspaces/office/freelance-payments/payment.controller.js";
import { PaymentService } from "../src/workspaces/office/freelance-payments/payment.service.js";

const actor: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const personId = "8a33ed2e-9f4a-4cf0-ae75-20d47b57ed5d";
const recordId = "45b8dc8e-0d28-4141-b8b0-c835be68d2b9";
const fileId = "ef4e248d-a8f9-419e-9d0a-aea57379c199";
const key = "ec0b6a22-bc5b-4685-a572-6b6e38f6ef31";
const res = {} as Response;
function request(input: { user?: AuthenticatedUser; params?: Record<string, string>; query?: Record<string, string>; body?: unknown }): Request {
  return {
    user: input.user, params: input.params ?? {}, query: input.query ?? {}, body: input.body,
    header: vi.fn((name: string) => name.toLowerCase() === "idempotency-key" ? key : undefined),
  } as unknown as Request;
}

afterEach(() => vi.restoreAllMocks());

describe("Freelance PaymentController", () => {
  it("requires authentication on every endpoint", async () => {
    for (const handler of [
      PaymentController.getPeople, PaymentController.createPerson, PaymentController.getRecordsByPerson,
      PaymentController.createRecord, PaymentController.updateRecord,
    ]) {
      await expect(handler(request({}), res)).rejects.toMatchObject({ code: "AUTHENTICATION_REQUIRED" });
    }
  });

  it("validates and forwards people and payment-record requests", async () => {
    const getPeople = vi.spyOn(PaymentService, "getPeople").mockResolvedValue([] as never);
    const createPerson = vi.spyOn(PaymentService, "createPerson").mockResolvedValue({ id: personId } as never);
    const getRecords = vi.spyOn(PaymentService, "getRecordsByPerson").mockResolvedValue([] as never);
    const createRecord = vi.spyOn(PaymentService, "createRecord").mockResolvedValue({ id: recordId } as never);
    const updateRecord = vi.spyOn(PaymentService, "updateRecord").mockResolvedValue({ id: recordId } as never);
    const ok = vi.spyOn(ResponseHelper, "ok").mockReturnValue(undefined as never);
    const created = vi.spyOn(ResponseHelper, "created").mockReturnValue(undefined as never);

    await PaymentController.getPeople(request({ user: actor, query: { type: PayeeType.FREELANCE } }), res);
    await PaymentController.createPerson(request({ user: actor, body: { type: PayeeType.FREELANCE, name: "Freelancer", phone: "" } }), res);
    await PaymentController.getRecordsByPerson(request({ user: actor, params: { personId }, query: { status: PaymentStatus.UNPAID } }), res);
    await PaymentController.createRecord(request({ user: actor, params: { personId }, body: {
      amount: "1000", recordDate: "2026-12-22", dueDate: "", proof: { storedFileId: fileId },
    } }), res);
    await PaymentController.updateRecord(request({ user: actor, params: { id: recordId }, body: { status: PaymentStatus.PAID } }), res);

    expect(getPeople).toHaveBeenCalledWith(actor, { type: PayeeType.FREELANCE });
    expect(createPerson).toHaveBeenCalledWith(actor, { type: PayeeType.FREELANCE, name: "Freelancer", phone: null });
    expect(getRecords).toHaveBeenCalledWith(actor, personId, { status: PaymentStatus.UNPAID });
    expect(createRecord).toHaveBeenCalledWith(actor, personId, expect.objectContaining({ amount: 1000, dueDate: null }), key);
    expect(updateRecord).toHaveBeenCalledWith(actor, recordId, { status: PaymentStatus.PAID });
    expect(ok).toHaveBeenCalledTimes(3);
    expect(created).toHaveBeenCalledTimes(2);
  });
});
