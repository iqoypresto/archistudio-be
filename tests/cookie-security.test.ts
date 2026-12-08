import { afterEach, describe, expect, it, vi } from "vitest";
import { Role } from "@prisma/client";
import { app } from "../src/app.js";
import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { AuthRepository } from "../src/shared/auth/auth.repository.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));
const token = signAccessToken({ sub: "u", sid: "a".repeat(64), role: Role.OWNER, username: "u", name: "User", jobTitle: "Owner" });
describe("Cookie-only authentication and CSRF", () => {
  afterEach(() => vi.restoreAllMocks());
  it("permits credentials only for a configured CORS origin", async () => {
    const allowed = await invokeApp(app, { method: "GET", path: "/api/v1/auth/csrf",
      headers: { Origin: "http://localhost:3000" }, browserDefaults: false, mockSession: false });
    expect(allowed.headers["access-control-allow-origin"]).toBe("http://localhost:3000");
    expect(allowed.headers["access-control-allow-credentials"]).toBe("true");
    const foreign = await invokeApp(app, { method: "GET", path: "/api/v1/auth/csrf",
      headers: { Origin: "https://untrusted.example" }, browserDefaults: false, mockSession: false });
    expect(foreign.headers["access-control-allow-origin"]).toBeUndefined();
  });
  it("rejects a valid Bearer token without an access cookie", async () => {
    const result = await invokeApp(app, { method: "GET", path: "/api/v1/auth/me",
      headers: { Authorization: `Bearer ${token}` }, browserDefaults: false, mockSession: false });
    expect(result.status).toBe(401);
  });
  it("rejects state changes without CSRF before querying credentials", async () => {
    const find = vi.spyOn(AuthRepository, "findUserByIdentifier");
    const result = await invokeApp(app, { method: "POST", path: "/api/v1/auth/login",
      body: { identifier: "user", password: "secret123" }, browserDefaults: false, mockSession: false });
    expect(result.status).toBe(403);
    expect(find).not.toHaveBeenCalled();
  });
  it("does not destroy refresh cookies on a recoverable CSRF mismatch", async () => {
    const result = await invokeApp(app, { method: "POST", path: "/api/v1/auth/refresh",
      headers: { Cookie: `${AUTH_COOKIES.refresh}=existing-session` },
      browserDefaults: false, mockSession: false });
    expect(result.status).toBe(403);
    expect(result.headers["set-cookie"]).toBeUndefined();
  });
  it("rejects revoked or disabled sessions even when JWT has not expired", async () => {
    const find = vi.spyOn(AuthRepository, "findActiveAccessSession").mockResolvedValue(null);
    const result = await invokeApp(app, { method: "GET", path: "/api/v1/auth/me",
      headers: { Cookie: `${AUTH_COOKIES.access}=${token}` }, browserDefaults: false, mockSession: false });
    expect(result.status).toBe(401);
    expect(find).toHaveBeenCalledExactlyOnceWith("a".repeat(64), expect.any(Date));
  });
  it("uses the current database role instead of stale JWT role and reads session once", async () => {
    const find = vi.spyOn(AuthRepository, "findActiveAccessSession").mockResolvedValue({ user: {
      id: "u", username: "u", name: "User", phone: "0812", role: Role.SUPERVISOR,
      jobTitle: "Supervisor", isActive: true, deletedAt: null,
    } } as never);
    const result = await invokeApp<{ data: { role: string; phone: string } }>(app, { method: "GET", path: "/api/v1/auth/me",
      headers: { Cookie: `${AUTH_COOKIES.access}=${token}` }, browserDefaults: false, mockSession: false });
    expect(result.status).toBe(200);
    expect(result.body.data).toMatchObject({ role: "SUPERVISOR", phone: "0812" });
    expect(result.body.data).not.toHaveProperty("tokenHash");
    expect(find).toHaveBeenCalledTimes(1);
  });
});
