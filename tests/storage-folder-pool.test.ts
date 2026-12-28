import { describe, expect, it, vi } from "vitest";
import { runFolderPool } from "../src/shared/storage/storage-folder-pool.js";

describe("storage child-folder concurrency", () => {
  it("limits concurrency to two and completes every item", async () => {
    let active = 0;
    let maximum = 0;
    const finished: number[] = [];
    await runFolderPool([1, 2, 3, 4, 5, 6], new AbortController().signal, async item => {
      active += 1; maximum = Math.max(maximum, active);
      await Promise.resolve();
      finished.push(item); active -= 1;
    });
    expect(maximum).toBe(2);
    expect(finished.sort()).toEqual([1, 2, 3, 4, 5, 6]);
    expect(active).toBe(0);
  });

  it("aborts and settles a running sibling before rejecting without starting later work", async () => {
    const failure = new Error("first folder failed");
    let rejectFirst: (error: Error) => void = () => undefined;
    let settleSibling: () => void = () => undefined;
    let siblingAborted = false;
    const started: number[] = [];
    const pool = runFolderPool([1, 2, 3], new AbortController().signal, async (item, signal) => {
      started.push(item);
      if (item === 1) await new Promise<void>((_resolve, reject) => { rejectFirst = reject; });
      if (item === 2) await new Promise<void>(resolve => {
        settleSibling = resolve;
        signal.addEventListener("abort", () => { siblingAborted = true; }, { once: true });
      });
    });
    const result = pool.catch(error => error);
    let settled = false;
    void result.then(() => { settled = true; });
    rejectFirst(failure);
    await vi.waitFor(() => expect(siblingAborted).toBe(true));
    expect(settled).toBe(false);
    expect(started).toEqual([1, 2]);
    settleSibling();
    expect(await result).toBe(failure);
    expect(started).toEqual([1, 2]);
  });

  it("does not start work for an aborted parent", async () => {
    const stop = new AbortController(); stop.abort();
    const operation = vi.fn();
    await expect(runFolderPool([1], stop.signal, operation)).rejects.toMatchObject({ name: "AbortError" });
    expect(operation).not.toHaveBeenCalled();
  });
});
