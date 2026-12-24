import { afterEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => {
  const settings = new Map<string, unknown>();
  const app = {
    set: vi.fn((name: string, value: unknown) => settings.set(name, value)),
    get: vi.fn((name: string) => settings.has(name) ? settings.get(name) : name === "trust proxy" ? false : undefined),
    use: vi.fn(),
  };
  return {
    settings,
    app,
    express: Object.assign(vi.fn(() => app), { json: vi.fn(() => vi.fn()) }),
    cors: vi.fn(() => vi.fn()),
    helmet: vi.fn(() => vi.fn()),
  };
});

async function loadApp(trustProxy: string) {
  vi.resetModules();
  vi.doMock("../src/core/config/env.config.js", () => ({
    env: { CORS_ORIGIN: "https://one.example, , https://two.example ", TRUST_PROXY: trustProxy },
  }));
  vi.doMock("express", () => ({ default: mocks.express }));
  vi.doMock("cors", () => ({ default: mocks.cors }));
  vi.doMock("helmet", () => ({ default: mocks.helmet }));
  vi.doMock("../src/shared/auth/csrf.middleware.js", () => ({ csrfProtection: vi.fn() }));
  vi.doMock("../src/core/http/morgan.middleware.js", () => ({ morganMiddleware: vi.fn() }));
  vi.doMock("../src/workspaces/router.js", () => ({ apiRouter: vi.fn() }));
  vi.doMock("../src/core/http/error-handler.middleware.js", () => ({ errorHandler: vi.fn() }));
  vi.doMock("../src/core/errors/response-error.util.js", () => ({
    ResponseError: class ResponseError extends Error {},
  }));

  const { app } = await import("../src/app.js");
  return app;
}

afterEach(() => {
  mocks.settings.clear();
  vi.doUnmock("express");
  vi.doUnmock("../src/core/config/env.config.js");
  vi.doUnmock("cors");
  vi.doUnmock("helmet");
  vi.doUnmock("../src/shared/auth/csrf.middleware.js");
  vi.doUnmock("../src/core/http/morgan.middleware.js");
  vi.doUnmock("../src/workspaces/router.js");
  vi.doUnmock("../src/core/http/error-handler.middleware.js");
  vi.doUnmock("../src/core/errors/response-error.util.js");
  vi.resetModules();
  vi.clearAllMocks();
});

describe("Express app configuration", () => {
  it("enables trust proxy for the explicit true value and trims CORS origins", async () => {
    const app = await loadApp("true");

    expect(app.get("trust proxy")).toBe(true);
    expect(mocks.cors).toHaveBeenCalledWith({
      origin: ["https://one.example", "https://two.example"],
      credentials: true,
    });
  });

  it("leaves Express trust proxy disabled for false", async () => {
    const app = await loadApp("false");

    expect(app.get("trust proxy")).toBe(false);
  });

  it("uses an integer hop count when the value is a non-negative integer", async () => {
    const app = await loadApp("2");

    expect(app.get("trust proxy")).toBe(2);
  });

  it.each(["-1", "1.5", "loopback, 10.0.0.0/8"])(
    "passes non-integer proxy configuration %s as a trimmed list",
    async (value) => {
      const app = await loadApp(value);

      expect(app.get("trust proxy")).toEqual(value.split(",").map((item) => item.trim()));
    },
  );
});
