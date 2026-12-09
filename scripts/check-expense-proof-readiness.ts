import { readdirSync, existsSync } from "node:fs";
import { join } from "node:path";
import { prisma } from "../src/core/config/prisma.client.js";

/** SELECT only: compare migration ledger with local files; never changes database state. */
async function main() {
  const applied = await prisma.$queryRaw<{ migration_name: string }[]>`
    SELECT migration_name FROM "_prisma_migrations" WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL`;
  const directory = join(process.cwd(), "prisma/migrations");
  const migrations = readdirSync(directory).filter(name => existsSync(join(directory, name, "migration.sql")));
  const pending = migrations.filter(name => !applied.some(row => row.migration_name === name)).sort();
  const state = await prisma.$queryRaw<{ table_name: string | null; expenses: bigint }[]>`
    SELECT to_regclass('public.expense_proofs')::text AS table_name, (SELECT count(*) FROM expenses) AS expenses`;
  const integrity = state[0]?.table_name ? await prisma.$queryRaw<{ proofs: bigint; missing_primary: bigint; over_limit: bigint }[]>`
    SELECT (SELECT count(*) FROM expense_proofs) AS proofs,
      (SELECT count(*) FROM expenses e WHERE NOT EXISTS (
        SELECT 1 FROM expense_proofs p WHERE p.expense_id = e.id AND p.stored_file_id = e.proof_stored_file_id AND p.sort_order = 0
      )) AS missing_primary,
      (SELECT count(*) FROM (SELECT expense_id FROM expense_proofs GROUP BY expense_id HAVING count(*) > 10) q) AS over_limit` : [];
  console.log(JSON.stringify({ pending, proofTableExists: Boolean(state[0]?.table_name),
    expenseCount: Number(state[0]?.expenses ?? 0),
    ...(integrity[0] && { proofCount: Number(integrity[0].proofs), missingPrimary: Number(integrity[0].missing_primary),
      overLimitExpenses: Number(integrity[0].over_limit) }) }, null, 2));
}
main().catch(error => { console.error(error instanceof Error ? error.message : "Readiness check failed"); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
