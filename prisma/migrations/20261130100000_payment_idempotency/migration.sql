CREATE TABLE "payment_idempotency_records" (
    "actor_id" TEXT NOT NULL,
    "idempotency_key" VARCHAR(128) NOT NULL,
    "request_hash" CHAR(64) NOT NULL,
    "payment_record_id" TEXT NOT NULL,
    "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT "payment_idempotency_records_pkey"
        PRIMARY KEY ("actor_id", "idempotency_key"),
    CONSTRAINT "payment_idempotency_records_payment_record_id_key"
        UNIQUE ("payment_record_id"),
    CONSTRAINT "payment_idempotency_records_actor_id_fkey"
        FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
    CONSTRAINT "payment_idempotency_records_payment_record_id_fkey"
        FOREIGN KEY ("payment_record_id") REFERENCES "payment_records"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "payment_idempotency_records_created_at_idx"
    ON "payment_idempotency_records"("created_at");
