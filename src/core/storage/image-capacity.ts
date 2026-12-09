import { ResponseError } from "../errors/response-error.util.js";

let running = false;
const waiting: Array<() => void> = [];

/** One decoder per instance; queue bounds compressed buffers while network I/O can overlap. */
export async function withImageCapacity<T>(operation: () => Promise<T>, signal?: AbortSignal): Promise<T> {
  signal?.throwIfAborted();
  if (running) {
    if (waiting.length >= 8) throw new ResponseError("RATE_LIMITED");
    await new Promise<void>((resolve, reject) => {
      const start = () => { signal?.removeEventListener("abort", abort); resolve(); };
      const abort = () => {
        const index = waiting.indexOf(start);
        if (index >= 0) waiting.splice(index, 1);
        reject(new ResponseError("STORAGE_UNAVAILABLE"));
      };
      waiting.push(start); signal?.addEventListener("abort", abort, { once: true });
      if (signal?.aborted) abort();
    });
  } else running = true;
  try { signal?.throwIfAborted(); return await operation(); }
  finally { const next = waiting.shift(); if (next) next(); else running = false; }
}
