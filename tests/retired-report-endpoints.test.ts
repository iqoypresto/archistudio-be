import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { Role } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

describe("Penghapusan Endpoint Kunci & Unlock Laporan Harian (Paket A)", () => {
  it("endpoint lama POST /api/v1/office/areas/:id/unlock tidak lagi tersedia (404)", async () => {
    const token = signAccessToken({
      sid: "a".repeat(64),
      sub: "owner-1",
      role: Role.OWNER,
      username: "owner",
      name: "Owner",
      jobTitle: "Owner",
    });

    const res = await invokeApp(app, {
      method: "POST",
      path: "/api/v1/office/areas/11111111-1111-4111-8111-111111111111/unlock",
      headers: { Cookie: `${AUTH_COOKIES.access}=${token}` },
      body: { unlockedThroughDate: "2026-11-18", reason: "Dispensasi" },
    });

    expect(res.status).toBe(404);
  });
});
