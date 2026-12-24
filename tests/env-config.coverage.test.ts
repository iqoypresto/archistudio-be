import { afterEach, describe, expect, it, vi } from "vitest";

const ENV_KEYS = [
  "NODE_ENV", "PORT", "TRUST_PROXY", "CORS_ORIGIN", "DATABASE_URL", "DIRECT_URL",
  "PG_POOL_MAX", "PG_POOL_IDLE_TIMEOUT_MS", "PG_POOL_CONNECTION_TIMEOUT_MS",
  "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "JWT_ACCESS_EXPIRES_IN",
  "JWT_REFRESH_EXPIRES_DAYS", "GOOGLE_CLIENT_ID", "GOOGLE_CLIENT_SECRET",
  "GOOGLE_REFRESH_TOKEN", "GOOGLE_DRIVE_FOLDER_ID", "FILE_SESSION_ENCRYPTION_KEY",
  "UPLOAD_CLEANUP_TOKEN",
];

const originalEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));

function setEnv(values: Record<string, string> = {}) {
  for (const key of ENV_KEYS) delete process.env[key];
  Object.assign(process.env, values);
}

async function loadEnv() {
  vi.resetModules();
  return (await import("../src/core/config/env.config.js")).env;
}

describe("environment configuration coverage", () => {
  afterEach(() => {
    for (const key of ENV_KEYS) {
      const value = originalEnv.get(key);
      if (value === undefined) delete process.env[key];
      else process.env[key] = value;
    }
    vi.doUnmock("dotenv/config");
    vi.resetModules();
  });

  it("applies development defaults and coerces valid pool settings", async () => {
    vi.doMock("dotenv/config", () => ({}));
    setEnv({ PORT: "4321", PG_POOL_MAX: "4", PG_POOL_IDLE_TIMEOUT_MS: "15000" });

    const env = await loadEnv();

    expect(env).toMatchObject({
      NODE_ENV: "development",
      PORT: 4321,
      DATABASE_URL: "postgresql://postgres:postgres@localhost:5432/archistudio_test",
      DIRECT_URL: "postgresql://postgres:postgres@localhost:5432/archistudio_test",
      PG_POOL_MAX: 4,
      PG_POOL_IDLE_TIMEOUT_MS: 15000,
      PG_POOL_CONNECTION_TIMEOUT_MS: 5000,
      JWT_REFRESH_EXPIRES_DAYS: 30,
      UPLOAD_CLEANUP_TOKEN: "",
    });
  });

  it("rejects invalid enum and numeric bounds", async () => {
    vi.doMock("dotenv/config", () => ({}));
    setEnv({ NODE_ENV: "staging", PORT: "0", PG_POOL_MAX: "21" });

    await expect(loadEnv()).rejects.toMatchObject({ issues: expect.arrayContaining([
      expect.objectContaining({ path: ["NODE_ENV"] }),
      expect.objectContaining({ path: ["PORT"] }),
      expect.objectContaining({ path: ["PG_POOL_MAX"] }),
    ]) });

    setEnv({ NODE_ENV: "test", JWT_ACCESS_SECRET: "short", JWT_REFRESH_SECRET: "tiny" });
    await expect(loadEnv()).rejects.toMatchObject({ issues: expect.arrayContaining([
      expect.objectContaining({ path: ["JWT_ACCESS_SECRET"] }),
      expect.objectContaining({ path: ["JWT_REFRESH_SECRET"] }),
    ]) });
  });

  it("accepts explicit, distinct production secrets and database URLs", async () => {
    vi.doMock("dotenv/config", () => ({}));
    setEnv({
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "a".repeat(32),
      JWT_REFRESH_SECRET: "b".repeat(32),
      DATABASE_URL: "postgresql://app:secret@db.internal/app",
      DIRECT_URL: "postgresql://migrate:secret@db.internal/app",
    });

    const env = await loadEnv();

    expect(env.NODE_ENV).toBe("production");
    expect(env.JWT_ACCESS_SECRET).toHaveLength(32);
    expect(env.JWT_REFRESH_SECRET).not.toBe(env.JWT_ACCESS_SECRET);
  });

  it("rejects default or short production secrets, equal secrets, and default database URLs", async () => {
    vi.doMock("dotenv/config", () => ({}));
    setEnv({
      NODE_ENV: "production",
      JWT_ACCESS_SECRET: "test-access-secret-key-min-16-chars",
      JWT_REFRESH_SECRET: "test-access-secret-key-min-16-chars",
    });

    await expect(loadEnv()).rejects.toMatchObject({ issues: expect.arrayContaining([
      expect.objectContaining({ path: ["JWT_ACCESS_SECRET"] }),
      expect.objectContaining({ path: ["JWT_REFRESH_SECRET"] }),
      expect.objectContaining({ message: "Production access and refresh secrets must be different." }),
      expect.objectContaining({ message: "Production requires explicit database connection strings." }),
    ]) });
  });
});
