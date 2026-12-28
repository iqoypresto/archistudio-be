import { afterEach, describe, expect, it, vi } from "vitest";
import { getDriveAccessToken } from "../src/core/storage/drive-oauth.client.js";

const mockedEnv = vi.hoisted(() => ({
  GOOGLE_CLIENT_ID: "client-id" as string | undefined,
  GOOGLE_CLIENT_SECRET: "client-secret" as string | undefined,
  GOOGLE_REFRESH_TOKEN: "refresh-token" as string | undefined,
}));
vi.mock("../src/core/config/env.config.js", () => ({ env: mockedEnv }));

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  mockedEnv.GOOGLE_CLIENT_ID = "client-id";
  mockedEnv.GOOGLE_CLIENT_SECRET = "client-secret";
  mockedEnv.GOOGLE_REFRESH_TOKEN = "refresh-token";
});

describe("Google Drive OAuth token client", () => {
  it("posts refresh credentials and reuses a fresh cached token", async () => {
    const fetchMock = vi.fn().mockResolvedValue(new Response(JSON.stringify({ access_token: "token-1", expires_in: 3600 }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getDriveAccessToken(true)).resolves.toBe("token-1");
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://oauth2.googleapis.com/token");
    expect(init?.method).toBe("POST");
    expect(String(init?.body)).toContain("grant_type=refresh_token");
    await expect(getDriveAccessToken()).resolves.toBe("token-1");
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("requires every OAuth credential before contacting Google", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    for (const key of ["GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET", "GOOGLE_REFRESH_TOKEN"] as const) {
      mockedEnv[key] = undefined;
      await expect(getDriveAccessToken(true)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
      mockedEnv[key] = `${key}-value`;
    }
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("rejects aborted callers, network failures, and unsuccessful responses", async () => {
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();
    await expect(getDriveAccessToken(true, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    fetchMock.mockRejectedValueOnce(new Error("network"));
    await expect(getDriveAccessToken(true)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    fetchMock.mockResolvedValueOnce(new Response(null, { status: 401 }));
    await expect(getDriveAccessToken(true)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });

  it("rejects malformed token payloads", async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(JSON.stringify({ expires_in: 10 }), { status: 200 }))
      .mockResolvedValueOnce(new Response(JSON.stringify({ access_token: "token", expires_in: "10" }), { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(getDriveAccessToken(true)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    await expect(getDriveAccessToken(true)).rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
  });
  it("classifies OAuth rejections without exposing provider secrets or descriptions", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      error: "invalid_grant", error_description: "secret refresh-token credential detail",
    }), { status: 400 })));
    const error = await getDriveAccessToken(true).catch((failure: unknown) => failure);
    expect(error).toMatchObject({ code: "STORAGE_UNAVAILABLE", httpStatus: 400, reason: "oauthInvalidGrant", retryable: false });
    expect(String(error)).not.toContain("secret");
    expect(String(error)).not.toContain("refresh-token");
  });
  it("keeps transport failure retryable and identifies missing OAuth config", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new Error("private endpoint information")));
    await expect(getDriveAccessToken(true)).rejects.toMatchObject({ reason: "oauthUnavailable", retryable: true });
    mockedEnv.GOOGLE_CLIENT_ID = undefined;
    await expect(getDriveAccessToken(true)).rejects.toMatchObject({ reason: "oauthConfigMissing", retryable: false });
  });
});
