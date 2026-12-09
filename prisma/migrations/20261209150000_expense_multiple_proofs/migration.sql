-- Additive: keep the legacy primary proof for older clients.
BEGIN;
CREATE TABLE "expense_proofs" (
  "id" TEXT NOT NULL PRIMARY KEY,
  "expense_id" TEXT NOT NULL REFERENCES "expenses"("id") ON DELETE CASCADE,
  "stored_file_id" TEXT NOT NULL UNIQUE REFERENCES "stored_files"("id"),
  "sort_order" INTEGER NOT NULL CHECK ("sort_order" >= 0 AND "sort_order" < 10),
  UNIQUE ("expense_id", "sort_order")
);
INSERT INTO "expense_proofs" ("id", "expense_id", "stored_file_id", "sort_order")
SELECT 'legacy-' || "id", "id", "proof_stored_file_id", 0 FROM "expenses";
COMMIT;
