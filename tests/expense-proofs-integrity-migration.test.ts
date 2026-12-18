import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { Prisma } from "@prisma/client";
import { describe, expect, it } from "vitest";
import { mapStoredFileGuardError } from "../src/core/errors/stored-file-guard-error.js";

const MIGRATION_PATH = resolve(
  process.cwd(),
  "prisma/migrations/20261218120000_expense_proofs_integrity/migration.sql",
);

describe("Migrasi integritas trigger expense_proofs", () => {
  it("memperbarui app_file_is_linked dan memasang guard_file_attachment pada expense_proofs", () => {
    const sql = readFileSync(MIGRATION_PATH, "utf8");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION app_file_is_linked(file_id text)");
    expect(sql).toContain("FROM expense_proofs WHERE stored_file_id = file_id");
    expect(sql).toContain("CREATE OR REPLACE FUNCTION app_guard_expense_proof_attachment()");
    expect(sql).toContain("NOT (NEW.sort_order = 0 AND id = NEW.expense_id)");
    expect(sql).toContain("CREATE TRIGGER guard_file_attachment");
    expect(sql).toContain("BEFORE INSERT OR UPDATE OF stored_file_id, expense_id, sort_order ON expense_proofs");
    expect(sql).toContain("RAISE EXCEPTION 'File is unavailable or already attached' USING ERRCODE = '23514'");
  });

  it("memetakan error SQLSTATE 23514 dari trigger expense_proofs ke INVALID_FILE_REFERENCE", () => {
    const unknownError = new Prisma.PrismaClientUnknownRequestError(
      'Invalid `prisma.expenseProof.create()` invocation:\n\nError occurred during query execution:\nConnectorError(ConnectorError { user_facing_error: None, kind: QueryError(PostgresError { code: "23514", message: "File is unavailable or already attached" }), transient: false })',
      { clientVersion: "6.19.3" },
    );
    expect(mapStoredFileGuardError(unknownError)?.code).toBe("INVALID_FILE_REFERENCE");
  });
});
