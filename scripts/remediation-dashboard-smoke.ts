import "dotenv/config";

async function main() {
  const base = "http://localhost:4000/api/v1";
  const login = await fetch(`${base}/auth/login`, { method: "POST", headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ identifier: process.env.SEED_OWNER_USERNAME || "owner",
      password: process.env.SEED_OWNER_PASSWORD || process.env.SEED_DEFAULT_PASSWORD || "ArchiStudio2026!" }) });
  const credentials = await login.json();
  if (!login.ok) throw new Error(`Login failed: ${login.status}`);
  const headers = { Authorization: `Bearer ${credentials.data.accessToken}` };
  try {
    const response = await fetch(`${base}/office/dashboard/summary?date=2026-11-30`, { headers });
    const data = await response.json();
    process.stdout.write(JSON.stringify({ status: response.status, code: data.error?.code, message: data.error?.message }) + "\n");
    if (!response.ok) process.exitCode = 1;
  } finally {
    await fetch(`${base}/auth/logout`, { method: "POST", headers: { ...headers, "Content-Type": "application/json" },
      body: JSON.stringify({ refreshToken: credentials.data.refreshToken }) });
  }
}

main().catch((error: unknown) => { process.stderr.write(String(error) + "\n"); process.exitCode = 1; });
