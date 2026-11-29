import { createHmac } from "node:crypto";
import { Prisma } from "@prisma/client";
import { env } from "../../configs/env.config.js";
import { prisma } from "../../configs/prisma-client.config.js";

export interface RateLimitBucketResult {
  hits: number;
  resetAt: Date;
}

let lastCleanupAt = 0;

function hashBucketKey(scope: string, subject: string): string {
  return createHmac("sha256", env.JWT_ACCESS_SECRET)
    .update(`${scope}:${subject.trim().toLowerCase()}`)
    .digest("hex");
}

async function cleanExpiredBuckets(now: Date): Promise<void> {
  if (now.getTime() - lastCleanupAt < 60_000) return;
  lastCleanupAt = now.getTime();
  await prisma.$executeRaw(Prisma.sql`
    DELETE FROM "rate_limit_buckets" WHERE "expires_at" <= ${now}
  `);
}

/** Atomically increments a shared PostgreSQL fixed-window counter. */
export async function consumeRateLimitBucket(
  scope: string,
  subject: string,
  now: Date,
  windowMs: number,
): Promise<RateLimitBucketResult> {
  await cleanExpiredBuckets(now);
  const windowStart = new Date(Math.floor(now.getTime() / windowMs) * windowMs);
  const resetAt = new Date(windowStart.getTime() + windowMs);
  const bucketKey = hashBucketKey(scope, subject);
  const rows = await prisma.$queryRaw<RateLimitBucketResult[]>(Prisma.sql`
    INSERT INTO "rate_limit_buckets"
      ("bucket_key", "window_started_at", "hit_count", "expires_at")
    VALUES (${bucketKey}, ${windowStart}, 1, ${resetAt})
    ON CONFLICT ("bucket_key") DO UPDATE SET
      "hit_count" = CASE
        WHEN "rate_limit_buckets"."window_started_at" = EXCLUDED."window_started_at"
          THEN "rate_limit_buckets"."hit_count" + 1
        ELSE 1
      END,
      "window_started_at" = EXCLUDED."window_started_at",
      "expires_at" = EXCLUDED."expires_at"
    RETURNING "hit_count" AS hits, "expires_at" AS "resetAt"
  `);
  const result = rows[0];
  if (!result) throw new Error("Rate limit counter did not return a row.");
  return result;
}
