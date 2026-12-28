import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  listen: vi.fn(),
  close: vi.fn(),
  info: vi.fn(),
  error: vi.fn(),
  disconnect: vi.fn(),
  runStorageJob: vi.fn(),
  preflightStorageWorker: vi.fn(),
  delay: vi.fn(),
}));

vi.mock("../src/app.js", () => ({ app: { listen: mocks.listen } }));
vi.mock("../src/core/config/env.config.js", () => ({ env: { PORT: 4321, NODE_ENV: "test" } }));
vi.mock("../src/core/config/logger.config.js", () => ({ logger: { info: mocks.info, error: mocks.error } }));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $disconnect: mocks.disconnect } }));
vi.mock("../src/shared/storage/drive-storage-job.service.js", () => ({ runStorageJob: mocks.runStorageJob, preflightStorageWorker: mocks.preflightStorageWorker }));
vi.mock("node:timers/promises", () => ({ setTimeout: mocks.delay }));

const originalArgv = process.argv;
const originalExitCode = process.exitCode;
let signalHandlers: Map<string, (...args: never[]) => void>;

beforeEach(() => {
  vi.resetModules();
  vi.clearAllMocks();
  signalHandlers = new Map();
  process.argv = [...originalArgv];
  process.exitCode = undefined;
  mocks.listen.mockImplementation((_port: number, onListen: () => void) => {
    onListen();
    return { close: mocks.close };
  });
  mocks.close.mockImplementation((callback: () => void) => callback());
  mocks.disconnect.mockResolvedValue(undefined);
  mocks.runStorageJob.mockResolvedValue(true);
  mocks.preflightStorageWorker.mockResolvedValue(undefined);
  mocks.delay.mockResolvedValue(undefined);
  vi.spyOn(process, "once").mockImplementation(((event: string | symbol, handler: (...args: never[]) => void) => {
    signalHandlers.set(String(event), handler);
    return process;
  }) as typeof process.once);
  vi.spyOn(process, "removeListener").mockReturnValue(process);
  vi.spyOn(process, "exit").mockImplementation((() => undefined) as never);
});

afterEach(() => {
  process.argv = originalArgv;
  process.exitCode = originalExitCode;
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

  it("disconnects after a successful one-shot storage job and removes both signal listeners", async () => {
    process.argv = [...originalArgv, "--once"];
    await import("../src/storage-worker.js");

    await vi.waitFor(() => expect(mocks.disconnect).toHaveBeenCalledOnce());
    expect(mocks.runStorageJob).toHaveBeenCalledOnce();
    expect(mocks.preflightStorageWorker).toHaveBeenCalledWith(expect.any(AbortSignal));
    expect(mocks.preflightStorageWorker.mock.invocationCallOrder[0]).toBeLessThan(mocks.runStorageJob.mock.invocationCallOrder[0]!);
    expect(mocks.delay).not.toHaveBeenCalled();
    expect(process.removeListener).toHaveBeenCalledWith("SIGTERM", expect.any(Function));
    expect(process.removeListener).toHaveBeenCalledWith("SIGINT", expect.any(Function));
  });

  it("logs a one-shot job failure and sets a failing exit code", async () => {
    process.argv = [...originalArgv, "--once"];
    mocks.runStorageJob.mockRejectedValueOnce(new Error("job failure"));
    await import("../src/storage-worker.js");

    await vi.waitFor(() => expect(mocks.disconnect).toHaveBeenCalledOnce());
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("cannot process jobs"), { code: "OPERATION_FAILED", phase: "claim-or-job" });
    expect(process.exitCode).toBe(1);
  });

  it("stops an idle continuous worker when SIGINT aborts its polling delay", async () => {
    mocks.runStorageJob.mockImplementationOnce(async () => {
      signalHandlers.get("SIGINT")?.();
      return false;
    });
    await import("../src/storage-worker.js");

    await vi.waitFor(() => expect(mocks.disconnect).toHaveBeenCalledOnce());
    expect(mocks.delay).toHaveBeenCalledWith(5_000, undefined, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(mocks.error).not.toHaveBeenCalled();
  });

  it("logs a continuous job error and exits cleanly when SIGTERM arrives during backoff", async () => {
    mocks.runStorageJob.mockRejectedValueOnce(new Error("job failure"));
    mocks.delay.mockImplementationOnce(async () => {
      signalHandlers.get("SIGTERM")?.();
      throw new Error("aborted backoff");
    });
    await import("../src/storage-worker.js");

    await vi.waitFor(() => expect(mocks.disconnect).toHaveBeenCalledOnce());
    expect(mocks.error).toHaveBeenCalledWith(expect.stringContaining("cannot process jobs"), { code: "OPERATION_FAILED", phase: "claim-or-job" });
    expect(mocks.delay).toHaveBeenCalledWith(30_000, undefined, expect.objectContaining({ signal: expect.any(AbortSignal) }));
    expect(process.exitCode).toBeUndefined();
  });

  it("logs an unexpected worker shutdown when final Prisma disconnect rejects", async () => {
    process.argv = [...originalArgv, "--once"];
    mocks.disconnect.mockRejectedValueOnce(new Error("disconnect failure"));
    await import("../src/storage-worker.js");

    await vi.waitFor(() => expect(mocks.error).toHaveBeenCalledWith("Storage worker stopped unexpectedly", { code: "OPERATION_FAILED" }));
    expect(process.exitCode).toBe(1);
  });

  it("stops before claiming jobs when the startup preflight fails without exposing its error text", async () => {
    process.argv = [...originalArgv, "--once"];
    mocks.preflightStorageWorker.mockRejectedValueOnce(new Error("postgresql://user:secret@db/private"));
    await import("../src/storage-worker.js");
    await vi.waitFor(() => expect(mocks.disconnect).toHaveBeenCalledOnce());
    await vi.waitFor(() => expect(process.exitCode).toBe(1));
    expect(mocks.runStorageJob).not.toHaveBeenCalled();
    expect(mocks.error).toHaveBeenCalledWith("Storage worker stopped unexpectedly", { code: "OPERATION_FAILED" });
    expect(JSON.stringify(mocks.error.mock.calls)).not.toContain("secret");
  });
});
