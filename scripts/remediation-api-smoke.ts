import "dotenv/config";

const baseUrl = "http://localhost:4000/api/v1";
const identifier = process.env.SEED_OWNER_USERNAME || "owner";
const password = process.env.SEED_OWNER_PASSWORD || process.env.SEED_DEFAULT_PASSWORD || "ArchiStudio2026!";

async function request(path: string, init?: RequestInit) {
  const response = await fetch(`${baseUrl}${path}`, init);
  return { status: response.status, retryAfter: response.headers.get("retry-after"), body: await response.json() };
}

async function main() {
  const login = await request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier, password }) });
  if (login.status !== 200) throw new Error(`Owner login failed: ${login.status}`);
  const { accessToken, refreshToken } = login.body.data;
  const authorization = { Authorization: `Bearer ${accessToken}` };
  const before = await request("/auth/me", { headers: authorization });
  const logout = await request("/auth/logout", { method: "POST", headers: { ...authorization, "Content-Type": "application/json" },
    body: JSON.stringify({ refreshToken }) });
  const after = await request("/auth/me", { headers: authorization });
  const fakeIdentifier = `audit-missing-${Date.now()}`;
  const attempts = [];
  for (let i = 0; i < 13; i++) {
    const result = await request("/auth/login", { method: "POST", headers: { "Content-Type": "application/json" },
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
