-- Pastikan partial unique index aktif per area terdaftar di riwayat migrasi resmi (BR-08).
CREATE UNIQUE INDEX IF NOT EXISTS "uq_active_area_assignment"
  ON "area_assignments" ("area_id")
  WHERE "end_date" IS NULL;

-- Indeks komposit daftar laporan harian Office (tie-breaker deterministik & filter utama).
CREATE INDEX "idx_daily_reports_date_id_desc"
  ON "daily_reports" ("report_date" DESC, "id" DESC);

CREATE INDEX "idx_daily_reports_area_date_id_desc"
  ON "daily_reports" ("area_id", "report_date" DESC, "id" DESC);

CREATE INDEX "idx_daily_reports_supervisor_date_id_desc"
  ON "daily_reports" ("supervisor_id", "report_date" DESC, "id" DESC);

-- Enum & tabel khusus domain Pembayaran Agent (Paket B — terisolasi dari Freelance).
CREATE TYPE "AgentPaymentEntryStatus" AS ENUM ('ACTIVE', 'VOIDED');

CREATE TABLE "agent_contracts" (
  "id" TEXT NOT NULL,
  "payee_id" TEXT NOT NULL,
  "contract_amount" BIGINT NOT NULL,
  "created_by_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "agent_contracts_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_contracts_payee_id_fkey" FOREIGN KEY ("payee_id") REFERENCES "external_payees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_contracts_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_contracts_amount_positive_check" CHECK ("contract_amount" > 0)
);

CREATE UNIQUE INDEX "agent_contracts_payee_id_key" ON "agent_contracts"("payee_id");

CREATE TABLE "agent_payments" (
  "id" TEXT NOT NULL,
  "contract_id" TEXT NOT NULL,
  "amount" BIGINT NOT NULL,
  "paid_at" DATE NOT NULL,
  "note" VARCHAR(500),
  "proof_stored_file_id" TEXT NOT NULL,
  "status" "AgentPaymentEntryStatus" NOT NULL DEFAULT 'ACTIVE',
  "void_reason" VARCHAR(500),
  "voided_at" TIMESTAMPTZ(3),
  "voided_by_id" TEXT,
  "created_by_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "agent_payments_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_payments_contract_id_fkey" FOREIGN KEY ("contract_id") REFERENCES "agent_contracts"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_payments_proof_stored_file_id_fkey" FOREIGN KEY ("proof_stored_file_id") REFERENCES "stored_files"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_payments_created_by_id_fkey" FOREIGN KEY ("created_by_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_payments_voided_by_id_fkey" FOREIGN KEY ("voided_by_id") REFERENCES "users"("id") ON DELETE SET NULL ON UPDATE CASCADE,
  CONSTRAINT "agent_payments_amount_positive_check" CHECK ("amount" > 0),
  CONSTRAINT "agent_payments_void_consistency_check" CHECK (
    ("status" = 'ACTIVE' AND "voided_at" IS NULL AND "void_reason" IS NULL)
    OR ("status" = 'VOIDED' AND "voided_at" IS NOT NULL AND "void_reason" IS NOT NULL)
  )
);

CREATE UNIQUE INDEX "agent_payments_proof_stored_file_id_key" ON "agent_payments"("proof_stored_file_id");
CREATE INDEX "agent_payments_contract_id_paid_at_id_idx" ON "agent_payments"("contract_id", "paid_at" DESC, "id" DESC);
CREATE INDEX "idx_agent_payments_active_contract"
  ON "agent_payments"("contract_id", "paid_at" DESC, "id" DESC)
  WHERE "status" = 'ACTIVE';

CREATE TABLE "agent_payment_idempotency_records" (
  "actor_id" TEXT NOT NULL,
  "idempotency_key" VARCHAR(128) NOT NULL,
  "request_hash" CHAR(64) NOT NULL,
  "agent_payment_id" TEXT NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  CONSTRAINT "agent_payment_idempotency_records_pkey" PRIMARY KEY ("actor_id", "idempotency_key"),
  CONSTRAINT "agent_payment_idempotency_records_actor_id_fkey" FOREIGN KEY ("actor_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_payment_idempotency_records_agent_payment_id_fkey" FOREIGN KEY ("agent_payment_id") REFERENCES "agent_payments"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE UNIQUE INDEX "agent_payment_idempotency_records_agent_payment_id_key" ON "agent_payment_idempotency_records"("agent_payment_id");
CREATE INDEX "agent_payment_idempotency_records_created_at_idx" ON "agent_payment_idempotency_records"("created_at");

CREATE TABLE "agent_owner_notes" (
  "id" TEXT NOT NULL,
  "payee_id" TEXT NOT NULL,
  "owner_id" TEXT NOT NULL,
  "content" VARCHAR(2000) NOT NULL,
  "created_at" TIMESTAMPTZ(3) NOT NULL DEFAULT CURRENT_TIMESTAMP,
  "updated_at" TIMESTAMPTZ(3) NOT NULL,
  CONSTRAINT "agent_owner_notes_pkey" PRIMARY KEY ("id"),
  CONSTRAINT "agent_owner_notes_payee_id_fkey" FOREIGN KEY ("payee_id") REFERENCES "external_payees"("id") ON DELETE RESTRICT ON UPDATE CASCADE,
  CONSTRAINT "agent_owner_notes_owner_id_fkey" FOREIGN KEY ("owner_id") REFERENCES "users"("id") ON DELETE RESTRICT ON UPDATE CASCADE
);

CREATE INDEX "agent_owner_notes_owner_id_payee_id_created_at_idx"
  ON "agent_owner_notes"("owner_id", "payee_id", "created_at" DESC);
