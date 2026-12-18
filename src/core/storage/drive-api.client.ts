import { getDriveAccessToken } from "./drive-oauth.client.js";
import { ResponseError } from "../errors/response-error.util.js";
import { setTimeout as delay } from "node:timers/promises";

const RETRY_LIMIT = 3;
const RETRYABLE_STATUS = new Set([429, 500, 502, 503, 504]);

export async function driveRequest(url: string, init: RequestInit = {}, retry = true): Promise<Response> {
  let forceRefresh = false;
  const limit = retry ? RETRY_LIMIT : 1;
  for (let attempt = 0; attempt < limit; attempt += 1) {
    init.signal?.throwIfAborted();
    const token = await getDriveAccessToken(forceRefresh, init.signal ?? undefined);
    const headers = new Headers(init.headers);
    headers.set("Authorization", `Bearer ${token}`);
    const response = await fetch(url, { ...init, headers, redirect: "manual", signal: init.signal ? AbortSignal.any([init.signal, AbortSignal.timeout(30_000)]) : AbortSignal.timeout(30_000) }).catch(async () => {
      if (init.signal?.aborted || attempt + 1 === limit) throw new ResponseError("STORAGE_UNAVAILABLE");
      await delay(250 * 2 ** attempt, undefined, { signal: init.signal ?? undefined });
      return null;
    });
    if (!response) continue;
    if (response.status === 401 && !forceRefresh) {
      await response.body?.cancel();
      forceRefresh = true;
      attempt -= 1;
      continue;
    }
    if (!RETRYABLE_STATUS.has(response.status) || attempt + 1 === limit) return response;
    await response.body?.cancel();
    await delay(250 * 2 ** attempt + Math.floor(Math.random() * 100), undefined, { signal: init.signal ?? undefined });
  }
  throw new ResponseError("STORAGE_UNAVAILABLE");
}
