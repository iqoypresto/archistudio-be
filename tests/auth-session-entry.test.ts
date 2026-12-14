import { describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

describe("Fast anonymous session entry", () => {
  it("returns a definitive no-session verdict without needing JWT/session database work", async () => {
    const result = await invokeApp(app, { method: "GET", path: "/api/v1/auth/me" });
    expect(result.status).toBe(401);
    expect(result.body).toMatchObject({ success: false, error: { code: "AUTH_SESSION_MISSING" } });
  });
  it("does not classify a refresh-only browser session as missing", async () => {
    const result = await invokeApp(app, { method: "GET", path: "/api/v1/auth/me", headers: { Cookie: `${AUTH_COOKIES.refresh}=fixture` } });
    expect(result.status).toBe(401);
    expect(result.body).toMatchObject({ success: false, error: { code: "AUTHENTICATION_REQUIRED" } });
  });
  it("does not bypass authentication just because an access cookie is present", async () => {
    const result = await invokeApp(app, { method: "GET", path: "/api/v1/auth/me", headers: { Cookie: `${AUTH_COOKIES.access}=invalid` } });
    expect(result.status).toBe(401);
    expect(result.body).not.toMatchObject({ error: { code: "AUTH_SESSION_MISSING" } });
  });
});
