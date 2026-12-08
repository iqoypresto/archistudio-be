import "dotenv/config";
import { CookieSmokeClient } from "./cookie-smoke-client.js";
async function main() {
  const client = new CookieSmokeClient();
  const login = await client.request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: process.env.SEED_OWNER_USERNAME || "owner",
      password: process.env.SEED_OWNER_PASSWORD || process.env.SEED_DEFAULT_PASSWORD || "ArchiStudio2026!" }) });
  if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
  try {
    const result = await client.request("/office/dashboard/summary?date=2026-11-30");
    process.stdout.write(JSON.stringify({ status: result.status, code: result.body.error?.code }) + "\n");
    if (result.status !== 200) process.exitCode = 1;
  } finally { await client.request("/auth/logout", { method: "POST" }); }
}
main().catch((error: unknown) => { process.stderr.write(String(error) + "\n"); process.exitCode = 1; });
