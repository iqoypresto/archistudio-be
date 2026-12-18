import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import type { PrismaClient, StoredFileStatus } from "@prisma/client";
import type { Pool } from "pg";
import { mapStoredFileGuardError } from "../src/core/errors/stored-file-guard-error.js";

async function createProofFile(
  prisma: PrismaClient,
  input: { targetId: string; areaId: string; userId: string; status: StoredFileStatus },
) {
  return prisma.storedFile.create({
    data: {
      purpose: "EXPENSE_PROOF",
      targetType: "EXPENSE",
      targetId: input.targetId,
      targetQualifier: input.areaId,
      uploadedById: input.userId,
      driveFolderId: "test",
      driveFileId: input.status === "READY" ? randomUUID() : null,
      fileName: "proof.jpg",
      mimeType: "image/jpeg",
      sizeBytes: 120,
      status: input.status,
    },
  });
}

async function assertGuardRejects(operation: Promise<unknown>, label: string): Promise<void> {
  const error = await operation.then(() => null, (failure: unknown) => failure);
  assert.ok(error, label);
  const pgCode = (error as { code?: string }).code;
  const mapped = mapStoredFileGuardError(error);
  assert.ok(pgCode === "23514" || mapped?.code === "INVALID_FILE_REFERENCE", `${label}: unexpected error`);
}

export async function verifyExpenseProofGuards(pool: Pool, prisma: PrismaClient): Promise<void> {
  const user = await prisma.user.findFirstOrThrow();
  const area = await prisma.area.findFirstOrThrow();
  const expenseId = randomUUID();
  const primary = await createProofFile(prisma, { targetId: expenseId, areaId: area.id, userId: user.id, status: "READY" });
  const secondary = await createProofFile(prisma, { targetId: expenseId, areaId: area.id, userId: user.id, status: "READY" });
  const unready = await createProofFile(prisma, { targetId: expenseId, areaId: area.id, userId: user.id, status: "UPLOADING" });

  await prisma.expense.create({
    data: {
      id: expenseId,
      projectId: area.projectId,
      areaId: area.id,
      supervisorId: user.id,
      category: "MEAL",
      expenseDate: new Date("2026-12-18T00:00:00Z"),
      amount: 50_000n,
      description: "Uji multi-proof trigger",
      proofStoredFileId: primary.id,
      proofs: { createMany: { data: [{ storedFileId: primary.id, sortOrder: 0 }, { storedFileId: secondary.id, sortOrder: 1 }] } },
    },
  });

  await assertGuardRejects(
    pool.query("UPDATE stored_files SET status = 'DELETE_PENDING' WHERE id = $1", [secondary.id]),
    "Secondary expense proof must be protected from non-READY status",
  );
  await assertGuardRejects(
    prisma.drawing.create({ data: { projectId: area.projectId, storedFileId: secondary.id } }),
    "Secondary expense proof must not be attachable to drawings",
  );
  await assertGuardRejects(
    prisma.expenseProof.create({ data: { expenseId, storedFileId: unready.id, sortOrder: 2 } }),
    "Unready file must not be attachable to expense_proofs",
  );
  await assertGuardRejects(
    prisma.expenseProof.create({ data: { expenseId, storedFileId: primary.id, sortOrder: 3 } }),
    "Already-linked primary proof must not be re-attached as secondary row",
  );
  process.stdout.write("PASS: expense_proofs database attachment and status guards\n");
}
