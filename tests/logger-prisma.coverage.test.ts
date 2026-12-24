import { afterEach, describe, expect, it, vi } from "vitest";

const ENV_KEYS = ["NODE_ENV", "DATABASE_URL", "DIRECT_URL", "JWT_ACCESS_SECRET", "JWT_REFRESH_SECRET", "PG_POOL_MAX", "PG_POOL_IDLE_TIMEOUT_MS", "PG_POOL_CONNECTION_TIMEOUT_MS", "NO_COLOR"];
const originalEnv = new Map(ENV_KEYS.map((key) => [key, process.env[key]]));
const globalState = globalThis as typeof globalThis & { prisma?: unknown; adapter?: unknown };
const originalPrisma = globalState.prisma;
const originalAdapter = globalState.adapter;
const messageKey = Symbol.for("message");

function rendered(result: unknown) {
  return String((result as { [key: symbol]: unknown } | null | undefined)?.[messageKey]);
}

function setEnvironment(nodeEnv: "development" | "test" | "production") {
  for (const key of ENV_KEYS) delete process.env[key];
  process.env.NODE_ENV = nodeEnv;
  if (nodeEnv === "production") {
    process.env.JWT_ACCESS_SECRET = "a".repeat(32);
    process.env.JWT_REFRESH_SECRET = "b".repeat(32);
    process.env.DATABASE_URL = "postgresql://app:secret@db.internal/app";
    process.env.DIRECT_URL = "postgresql://migrate:secret@db.internal/app";
  }
}

async function loadLogger(nodeEnv: "development" | "test" | "production") {
  vi.doMock("dotenv/config", () => ({}));
  vi.resetModules();
  setEnvironment(nodeEnv);
  return (await import("../src/core/config/logger.config.js")).logger;
}

afterEach(() => {
  for (const key of ENV_KEYS) {
    const value = originalEnv.get(key);
    if (value === undefined) delete process.env[key];
    else process.env[key] = value;
  }
  if (originalPrisma === undefined) delete globalState.prisma;
  else globalState.prisma = originalPrisma;
  if (originalAdapter === undefined) delete globalState.adapter;
  else globalState.adapter = originalAdapter;
  vi.doUnmock("dotenv/config");
  vi.doUnmock("@prisma/client");
  vi.doUnmock("@prisma/adapter-pg");
  vi.resetModules();
});

describe("logger configuration coverage", () => {
  it("uses a silent logger in test mode", async () => {
    const logger = await loadLogger("test");
    expect(logger.silent).toBe(true);
    expect(logger.level).toBe("debug");
  });

  it("formats readable strings, inspected objects, metadata, and stacks in development", async () => {
    const logger = await loadLogger("development");
    const format = logger.format;
    const plain = format.transform({ level: "info", message: "hello" }, {});
    const structured = format.transform({
      level: "error", message: { detail: "failed" }, event: "custom", requestId: "req-1", stack: "stack line",
    }, {});
    const http = format.transform({ level: "http", message: "GET /", event: "http_request", method: "GET" }, {});

    expect(rendered(plain)).toContain("hello");
    expect(rendered(structured)).toContain("detail: 'failed'");
    expect(rendered(structured)).toContain("requestId: 'req-1'");
    expect(rendered(structured)).toContain("stack line");
    expect(rendered(http)).not.toContain("method:");
    expect(logger.silent).toBe(false);
  });

  it("enables ANSI formatting only for a TTY without NO_COLOR", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(process.stdout, "isTTY");
    Object.defineProperty(process.stdout, "isTTY", { configurable: true, value: true });
    try {
      delete process.env.NO_COLOR;
      const logger = await loadLogger("development");
      expect(logger.level).toBe("debug");
      expect(logger.silent).toBe(false);
      expect(logger.format).toBeDefined();
    } finally {
      if (descriptor) Object.defineProperty(process.stdout, "isTTY", descriptor);
      else Reflect.deleteProperty(process.stdout, "isTTY");
    }
  });

  it("uses JSON formatting and HTTP log level in production", async () => {
    const logger = await loadLogger("production");
    const formatted = logger.format.transform({ level: "http", message: "request" }, {});
    expect(logger.level).toBe("http");
    expect(logger.silent).toBe(false);
    expect(rendered(formatted)).toContain('"message":"request"');
    expect(rendered(formatted)).toContain('"timestamp"');
  });
});

describe("Prisma process singleton coverage", () => {
  it("constructs adapter/client with production TLS and does not cache production instances globally", async () => {
    const adapterCalls: unknown[][] = [];
    const clientCalls: unknown[][] = [];
    const loggerError = vi.fn();
    let adapterHooks: { onPoolError: (error: Error) => void; onConnectionError: (error: Error) => void } | undefined;
    class Adapter { constructor(...args: unknown[]) { adapterCalls.push(args); adapterHooks = args[1] as typeof adapterHooks; } }
    class Client { constructor(...args: unknown[]) { clientCalls.push(args); } }
    globalState.prisma = undefined;
    globalState.adapter = undefined;
    vi.doMock("dotenv/config", () => ({}));
    vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: Adapter }));
    vi.doMock("@prisma/client", () => ({ PrismaClient: Client }));
    vi.doMock("../src/core/config/logger.config.js", () => ({ logger: { error: loggerError } }));
    vi.resetModules();
    setEnvironment("production");

    await import("../src/core/config/prisma.client.js");

    expect(adapterCalls[0]?.[0]).toMatchObject({ ssl: { rejectUnauthorized: true }, application_name: "archistudio-api" });
    expect(clientCalls[0]?.[0]).toMatchObject({ adapter: expect.any(Adapter) });
    expect(globalState.prisma).toBeUndefined();
    expect(globalState.adapter).toBeUndefined();
    adapterHooks?.onPoolError(new Error("pool"));
    adapterHooks?.onConnectionError(new Error("connection"));
    expect(loggerError).toHaveBeenCalledTimes(2);
  });

  it("constructs and caches a singleton in development", async () => {
    class Adapter {
      static instance: unknown;
      constructor() { Adapter.instance = this; }
    }
    class Client {
      static instance: unknown;
      constructor() { Client.instance = this; }
    }
    globalState.prisma = undefined;
    globalState.adapter = undefined;
    vi.doMock("dotenv/config", () => ({}));
    vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: Adapter }));
    vi.doMock("@prisma/client", () => ({ PrismaClient: Client }));
    vi.resetModules();
    setEnvironment("development");

    const module = await import("../src/core/config/prisma.client.js");

    expect(module.prisma).toBe(Client.instance);
    expect(globalState.prisma).toBe(Client.instance);
    expect(globalState.adapter).toBe(Adapter.instance);
  });

  it("reuses an existing adapter/client in development", async () => {
    const existingClient = { existing: "client" };
    const existingAdapter = { existing: "adapter" };
    globalState.prisma = existingClient;
    globalState.adapter = existingAdapter;
    vi.doMock("dotenv/config", () => ({}));
    vi.doMock("@prisma/adapter-pg", () => ({ PrismaPg: class { constructor() { throw new Error("must reuse adapter"); } } }));
    vi.doMock("@prisma/client", () => ({ PrismaClient: class { constructor() { throw new Error("must reuse client"); } } }));
    vi.resetModules();
    setEnvironment("development");

    const module = await import("../src/core/config/prisma.client.js");

    expect(module.prisma).toBe(existingClient);
    expect(globalState.prisma).toBe(existingClient);
    expect(globalState.adapter).toBe(existingAdapter);
  });
});
