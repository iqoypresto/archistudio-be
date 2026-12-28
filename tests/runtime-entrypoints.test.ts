import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
  close: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  disconnect: vi.fn(),
}));

vi.mock("../src/app.js", () => ({ app: { listen: mocks.listen } }));
vi.mock("../src/core/config/env.config.js", () => ({ env: { PORT: 4321, NODE_ENV: "test" } }));
vi.mock("../src/core/config/logger.config.js", () => ({ logger: { info: mocks.info, error: mocks.error } }));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $disconnect: mocks.disconnect } }));

let signalHandlers: Map<string, (...args: never[]) => void>;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  signalHandlers = new Map();
  mocks.listen.mockImplementation((_port: number, onListen: () => void) => {
    onListen();
    return { close: mocks.close };
  });
  mocks.close.mockImplementation((callback: () => void) => callback());
  mocks.disconnect.mockResolvedValue(undefined);
  vi.spyOn(process, "once").mockImplementation(((event: string | symbol, handler: (...args: never[]) => void) => {
    signalHandlers.set(String(event), handler);
    return process;
  }) as typeof process.once);
  vi.spyOn(process, "removeListener").mockReturnValue(process);
  vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
});

afterEach(() => {
  vi.restoreAllMocks();
});

describe("runtime entrypoints", () => {
  it("starts the HTTP server and disconnects Prisma after SIGTERM closes it", async () => {
    await import("../src/server.js");

    expect(mocks.listen).toHaveBeenCalledWith(4321, expect.any(Function));
    expect(mocks.info).toHaveBeenCalledWith(expect.stringContaining("4321 (test)"));
    signalHandlers.get("SIGTERM")?.();
    await vi.waitFor(() => expect(process.exit).toHaveBeenCalledWith(0));

    expect(mocks.close).toHaveBeenCalledOnce();
    expect(mocks.disconnect).toHaveBeenCalledOnce();
    expect(mocks.info).toHaveBeenCalledWith(expect.stringContaining("SIGTERM"));
  });
});
