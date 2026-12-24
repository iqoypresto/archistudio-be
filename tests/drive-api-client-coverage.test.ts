import { afterEach, describe, expect, it, vi } from "vitest";
import * as oauth from "../src/core/storage/drive-oauth.client.js";
import { driveRequest } from "../src/core/storage/drive-api.client.js";

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("Drive API request authentication and retries", () => {
  it("adds the OAuth bearer token and preserves request options", async () => {
    const token = vi.spyOn(oauth, "getDriveAccessToken").mockResolvedValue("access-token");
    const fetchMock = vi.fn().mockResolvedValue(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    const response = await driveRequest("https://drive.test/files", {
      method: "GET", headers: { Accept: "application/json" }, signal: controller.signal,
    }, false);
    expect(response.status).toBe(200);
    expect(token).toHaveBeenCalledWith(false, controller.signal);
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe("https://drive.test/files");
    expect(init).toMatchObject({ method: "GET", redirect: "manual" });
    expect(new Headers(init?.headers).get("authorization")).toBe("Bearer access-token");
    expect(init?.signal?.aborted).toBe(false);
  });

  it("refreshes the access token once after a 401", async () => {
    const token = vi.spyOn(oauth, "getDriveAccessToken").mockResolvedValueOnce("old-token").mockResolvedValueOnce("new-token");
    const fetchMock = vi.fn().mockResolvedValueOnce(new Response(null, { status: 401 }))
      .mockResolvedValueOnce(new Response("ok", { status: 200 }));
    vi.stubGlobal("fetch", fetchMock);
    await expect(driveRequest("https://drive.test/files")).resolves.toMatchObject({ status: 200 });
    expect(token.mock.calls).toEqual([[false, undefined], [true, undefined]]);
    expect(new Headers(fetchMock.mock.calls[1]?.[1]?.headers).get("authorization")).toBe("Bearer new-token");
  });

  it("returns ordinary client responses without retrying them", async () => {
    vi.spyOn(oauth, "getDriveAccessToken").mockResolvedValue("token");
    const fetchMock = vi.fn().mockResolvedValue(new Response("bad request", { status: 400 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await driveRequest("https://drive.test/files", {}, false);
    expect(response.status).toBe(400);
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("retries transient HTTP responses and returns the final response", async () => {
    vi.spyOn(oauth, "getDriveAccessToken").mockResolvedValue("token");
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(null, { status: 503 }))
      .mockResolvedValueOnce(new Response(null, { status: 429 }))
      .mockResolvedValueOnce(new Response("still unavailable", { status: 504 }));
    vi.stubGlobal("fetch", fetchMock);
    const response = await driveRequest("https://drive.test/files");
    expect(response.status).toBe(504);
    expect(fetchMock).toHaveBeenCalledTimes(3);
  });

  it("retries a transient fetch rejection and maps the final failure", async () => {
    vi.spyOn(oauth, "getDriveAccessToken").mockResolvedValue("token");
    const fetchMock = vi.fn().mockRejectedValue(new Error("socket reset"));
    vi.stubGlobal("fetch", fetchMock);
    await expect(driveRequest("https://drive.test/files", {}, false))
      .rejects.toMatchObject({ code: "STORAGE_UNAVAILABLE" });
    expect(fetchMock).toHaveBeenCalledOnce();
  });

  it("does not request a token or fetch when the caller signal is already aborted", async () => {
    const token = vi.spyOn(oauth, "getDriveAccessToken").mockResolvedValue("token");
    const fetchMock = vi.fn();
    vi.stubGlobal("fetch", fetchMock);
    const controller = new AbortController();
    controller.abort();
    await expect(driveRequest("https://drive.test/files", { signal: controller.signal }))
      .rejects.toMatchObject({ name: "AbortError" });
    expect(token).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
