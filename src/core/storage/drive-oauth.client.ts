import { env } from "../config/env.config.js";
import { DriveError } from "./drive-error.js";

interface OAuthTokenResponse {
  access_token?: unknown;
  expires_in?: unknown;
}

let cachedToken: { value: string; expiresAt: number } | null = null;

function requireOAuthConfig(): { clientId: string; clientSecret: string; refreshToken: string } {
  const { GOOGLE_CLIENT_ID, GOOGLE_CLIENT_SECRET, GOOGLE_REFRESH_TOKEN } = env;
  if (!GOOGLE_CLIENT_ID || !GOOGLE_CLIENT_SECRET || !GOOGLE_REFRESH_TOKEN) {
    throw new DriveError(400, "oauthConfigMissing");
  }
  return { clientId: GOOGLE_CLIENT_ID, clientSecret: GOOGLE_CLIENT_SECRET, refreshToken: GOOGLE_REFRESH_TOKEN };
}

export async function getDriveAccessToken(forceRefresh = false, signal?: AbortSignal): Promise<string> {
  signal?.throwIfAborted();
  if (!forceRefresh && cachedToken && cachedToken.expiresAt > Date.now() + 60_000) return cachedToken.value;
  const config = requireOAuthConfig();
  const body = new URLSearchParams({
    client_id: config.clientId,
    client_secret: config.clientSecret,
    refresh_token: config.refreshToken,
    grant_type: "refresh_token",
  });
  const response = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body,
    signal: signal ? AbortSignal.any([signal, AbortSignal.timeout(15_000)]) : AbortSignal.timeout(15_000),
  }).catch(() => {
    throw new DriveError(503, signal?.aborted ? "oauthTimeout" : "oauthUnavailable");
  });
  if (!response.ok) {
    const failure: unknown = await response.json().catch(() => null);
    const code = failure && typeof failure === "object" && "error" in failure ? failure.error : null;
    const reason = code === "invalid_grant" ? "oauthInvalidGrant" : code === "invalid_client" ? "oauthInvalidClient" : "oauthRejected";
    throw new DriveError(response.status, reason);
  }
  const payload = await response.json().catch(() => { throw new DriveError(502, "oauthMalformedResponse"); }) as OAuthTokenResponse;
  if (!payload || typeof payload.access_token !== "string" || !payload.access_token ||
      typeof payload.expires_in !== "number" || !Number.isFinite(payload.expires_in) || payload.expires_in <= 0) {
    throw new DriveError(502, "oauthMalformedResponse");
  }
  cachedToken = { value: payload.access_token, expiresAt: Date.now() + payload.expires_in * 1000 };
  return cachedToken.value;
}
