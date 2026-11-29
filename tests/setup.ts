import { vi } from "vitest";

// Route tests exercise business behavior with isolated repositories. Rate limits
// use PostgreSQL in production and are verified separately from these mocks.
vi.mock("../src/utils/rate-limit/rate-limit.repository.js", () => ({
  consumeRateLimitBucket: vi.fn(async () => ({
    hits: 1,
    resetAt: new Date(Date.now() + 60_000),
  })),
}));
