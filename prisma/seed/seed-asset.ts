import { readFile } from "node:fs/promises";
import { z } from "zod";
import type { Prisma, StoragePurpose, StorageTargetType } from "@prisma/client";
import { getDriveFileMetadata, assertDriveFileMatchesStoredFile } from "../../src/core/storage/drive-file.adapter.js";
import { seedAssetSchema, type SeedAsset } from "./seed-config.js";
import type { SeedSnapshot } from "./seed-snapshot.repository.js";

export async function seedAssets(snapshot: SeedSnapshot, assetsPath?: string) {
  if (assetsPath) return z.array(seedAssetSchema).parse(JSON.parse(await readFile(assetsPath, "utf8")));
  return snapshot.files.filter(file => file.status === "READY" && file.driveFileId?.trim())
    .flatMap(file => { const parsed = seedAssetSchema.safeParse(file); return parsed.success ? [parsed.data] : []; });
}
export function chooseSeedAssets(assets: SeedAsset[]) {
  const photo = assets.filter(a => a.purpose === "REPORT_PHOTO");
  const groups = { daily: photo.slice(0, 12), manager: [...assets.filter(a => a.purpose === "SITE_MANAGER_REPORT_PHOTO"),
    ...photo.slice(12)].slice(0, 3), expense: assets.filter(a => a.purpose === "EXPENSE_PROOF").slice(0, 4),
    payment: assets.filter(a => a.purpose === "PAYMENT_PROOF").slice(0, 2) };
  const required = { daily: 12, manager: 3, expense: 4, payment: 2 };
  for (const key of Object.keys(required) as (keyof typeof required)[]) {
    if (groups[key].length < required[key]) throw new Error(`File nyata untuk ${key} kurang: perlu ${required[key]}, tersedia ${groups[key].length}.`);
  }
  const selected = Object.values(groups).flat();
  if (new Set(selected.map(a => a.id)).size !== selected.length ||
    new Set(selected.map(a => a.driveFileId)).size !== selected.length) throw new Error("Aset seed duplikat.");
  return groups;
}
export type SeedAssets = ReturnType<typeof chooseSeedAssets>;
export async function verifySeedAssets(assets: SeedAsset[]) {
  for (const asset of assets) {
    const meta = await getDriveFileMetadata(asset.driveFileId, AbortSignal.timeout(10_000));
    assertDriveFileMatchesStoredFile(meta, asset);
  }
}
export function createSeedFile(tx: Prisma.TransactionClient, asset: SeedAsset,
  context: { purpose: StoragePurpose; targetType: StorageTargetType; targetId: string; targetQualifier?: string;
    uploadedById: string; uploadedAt: Date }) {
  return tx.storedFile.create({ data: { ...asset, ...context, status: "READY" } });
}
