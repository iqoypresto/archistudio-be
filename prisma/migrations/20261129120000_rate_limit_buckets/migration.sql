CREATE TABLE "rate_limit_buckets" (
    "bucket_key" VARCHAR(64) NOT NULL,
    "window_started_at" TIMESTAMPTZ(3) NOT NULL,
    "hit_count" INTEGER NOT NULL,
    "expires_at" TIMESTAMPTZ(3) NOT NULL,
    CONSTRAINT "rate_limit_buckets_pkey" PRIMARY KEY ("bucket_key")
);

CREATE INDEX "rate_limit_buckets_expires_at_idx"
    ON "rate_limit_buckets"("expires_at");
