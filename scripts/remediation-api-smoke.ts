import "dotenv/config";

import { CookieSmokeClient } from "./cookie-smoke-client.js";
const client = new CookieSmokeClient();
const identifier = process.env.SEED_OWNER_USERNAME || "owner";
const password = process.env.SEED_OWNER_PASSWORD || process.env.SEED_DEFAULT_PASSWORD || "ArchiStudio2026!";

async function main() {
  const login = await client.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }) });
  if (login.status !== 200) throw new Error(`Owner login failed: ${login.status}`);
  const before = await client.request("/auth/me");
  const logout = await client.request("/auth/logout", { method: "POST" });
  const after = await client.request("/auth/me");
  const fakeIdentifier = `audit-missing-${Date.now()}`;
  const attempts = [];
  for (let i = 0; i < 13; i++) {
    const result = await client.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ identifier: fakeIdentifier, password: "invalid-password" }) });
    attempts.push(result.status);
  }
  const result = { meBeforeLogout: before.status, logout: logout.status,
    meAfterLogout: after.status, badLoginStatuses: attempts,
    rateLimitRetryAfter: attempts.at(-1) === 429 };
  process.stdout.write(JSON.stringify(result) + "\n");
  if (before.status !== 200 || logout.status !== 200 || after.status !== 401 || attempts.at(-1) !== 429) process.exitCode = 1;
}

main().catch((error: unknown) => { process.stderr.write(String(error) + "\n"); process.exitCode = 1; });
