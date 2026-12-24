import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const workerHarness = vi.hoisted(() => {
  const instances: WorkerStub[] = [];
  let onConstruct: (() => void) | undefined;
  class WorkerStub {
    readonly handlers = new Map<string, (...args: unknown[]) => void>();
    readonly terminate = vi.fn(async () => 0);
    constructor(readonly source: string, readonly options: { eval: boolean; workerData: Record<string, unknown> }) {
      instances.push(this);
      onConstruct?.();
    }
    once(event: string, handler: (...args: unknown[]) => void) {
      this.handlers.set(event, handler);
      return this;
    }
    emit(event: string, ...args: unknown[]) {
      const handler = this.handlers.get(event);
      this.handlers.delete(event);
      handler?.(...args);
    }
  }
  return { instances, WorkerStub, setOnConstruct: (callback?: () => void) => { onConstruct = callback; } };
});

vi.mock("node:worker_threads", () => ({ Worker: workerHarness.WorkerStub }));

import { renderPdf } from "../src/core/pdf/pdf-renderer.js";

const document = { content: [{ text: "Daily report" }] };

beforeEach(() => {
  workerHarness.instances.length = 0;
  workerHarness.setOnConstruct(undefined);
});
afterEach(() => vi.restoreAllMocks());

describe("renderPdf", () => {
  it("serializes layouts/footer, returns bytes, and terminates its worker", async () => {
    const doc = {
      content: [{ table: { body: [["A"]] }, layout: { paddingLeft: () => 1 } }],
      footer: (page: number, total: number) => ({ columns: [{ text: "A" }, { text: `Page ${page}/${total}` }] }),
    };
    const pending = renderPdf(doc, new AbortController().signal);
    const worker = workerHarness.instances[0];

    expect(JSON.parse(String(worker?.options.workerData.doc))).toEqual({
      content: [{ table: { body: [["A"]] }, layout: "archiGrid" }],
    });
    expect(JSON.parse(String(worker?.options.workerData.footer))).toEqual({
      columns: [{ text: "A" }, { text: "Page 1/1" }],
    });
    worker?.emit("message", { bytes: Uint8Array.from([37, 80, 68, 70]) });

    await expect(pending).resolves.toEqual(Buffer.from("%PDF"));
    expect(worker?.terminate).toHaveBeenCalledOnce();
  });

  it("maps a worker size-limit response to PDF_EXPORT_TOO_LARGE", async () => {
    const pending = renderPdf(document, new AbortController().signal);
    workerHarness.instances[0]?.emit("message", { error: "TOO_LARGE" });
    await expect(pending).rejects.toMatchObject({ code: "PDF_EXPORT_TOO_LARGE" });
  });

  it("maps worker failures and exits to PDF_PHOTO_UNAVAILABLE", async () => {
    const first = renderPdf(document, new AbortController().signal);
    workerHarness.instances[0]?.emit("message", { error: "FAILED" });
    await expect(first).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });

    const second = renderPdf(document, new AbortController().signal);
    workerHarness.instances[1]?.emit("error", new Error("worker error"));
    await expect(second).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });

    const third = renderPdf(document, new AbortController().signal);
    workerHarness.instances[2]?.emit("exit", 1);
    await expect(third).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
  });

  it("rejects an already-aborted signal before starting a worker", async () => {
    const controller = new AbortController();
    controller.abort();

    await expect(renderPdf(document, controller.signal)).rejects.toMatchObject({ name: "AbortError" });
    expect(workerHarness.instances).toHaveLength(0);
  });

  it("limits concurrent work and rejects an active render when its signal aborts", async () => {
    const controller = new AbortController();
    const first = renderPdf(document, controller.signal);
    await expect(renderPdf(document, new AbortController().signal)).rejects.toMatchObject({ code: "RATE_LIMITED" });
    controller.abort();
    await expect(first).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
  });

  it("handles an abort occurring during worker startup", async () => {
    const controller = new AbortController();
    workerHarness.setOnConstruct(() => controller.abort());

    await expect(renderPdf(document, controller.signal)).rejects.toMatchObject({ code: "PDF_PHOTO_UNAVAILABLE" });
  });
});
