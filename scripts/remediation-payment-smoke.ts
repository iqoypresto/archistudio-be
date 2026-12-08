import "dotenv/config";
import { randomUUID } from "node:crypto";
import { prisma } from "../src/core/config/prisma.client.js";

import { CookieSmokeClient } from "./cookie-smoke-client.js";
const client = new CookieSmokeClient();
const identifier = process.env.SEED_OWNER_USERNAME || "owner";
const password = process.env.SEED_OWNER_PASSWORD || process.env.SEED_DEFAULT_PASSWORD || "ArchiStudio2026!";

async function call(path: string, method = "GET", body?: unknown, key?: string) {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (key) headers["Idempotency-Key"] = key;
  return client.request(path, { method, headers,
    ...(body === undefined ? {} : { body: JSON.stringify(body) }) });
}

async function main() {
  let payeeId: string | null = null;
  let loggedIn = false;
  try {
    const login = await call("/auth/login", "POST", { identifier, password });
    if (login.status !== 200) throw new Error(`Login failed: ${login.status}`);
    loggedIn = true;
    const person = await call("/office/payments/people", "POST", {
      type: "FREELANCE", name: `Audit Idempotency ${Date.now()}`,
    });
    if (person.status !== 201) throw new Error(`Payee create failed: ${person.status}`);
    payeeId = person.body.data.id;
    const path = `/office/payments/people/${payeeId}/records`;
    const key = randomUUID();
    const record = { status: "UNPAID", amount: 125000, recordDate: "2026-11-29" };
    const first = await call(path, "POST", record, key);
    const replay = await call(path, "POST", record, key);
    const conflict = await call(path, "POST", { ...record, amount: 150000 }, key);
    const distinct = await call(path, "POST", record, randomUUID());
    const list = await call(path);
    const result = { first: first.status, replay: replay.status, conflict: conflict.status,
      distinct: distinct.status, sameReplayId: first.body.data?.id === replay.body.data?.id,
      distinctId: first.body.data?.id !== distinct.body.data?.id,
      recordCount: list.body.data?.length ?? null };
    process.stdout.write(JSON.stringify(result) + "\n");
    if (first.status !== 201 || replay.status !== 201 || conflict.status !== 409 ||
        distinct.status !== 201 || !result.sameReplayId || !result.distinctId || result.recordCount !== 2) process.exitCode = 1;
  } finally {
    if (payeeId) {
      await prisma.$executeRaw`DELETE FROM payment_idempotency_records WHERE payment_record_id IN (SELECT id FROM payment_records WHERE payee_id = ${payeeId})`;
      await prisma.$executeRaw`DELETE FROM payment_records WHERE payee_id = ${payeeId}`;
      await prisma.$executeRaw`DELETE FROM external_payees WHERE id = ${payeeId}`;
    }
    if (loggedIn) await call("/auth/logout", "POST").catch(() => undefined);
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => { process.stderr.write(String(error) + "\n"); process.exitCode = 1; });
