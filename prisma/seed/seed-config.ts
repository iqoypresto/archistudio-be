import { createHash } from "node:crypto";
import { z } from "zod";
import { isValidDateOnly, toBusinessDateString } from "../../src/core/time/business-date.js";

const NAMESPACE = Buffer.from("f1f7273169184a3fa6a91bcd554e810d", "hex");
export function seedId(key: string) {
  const bytes = createHash("sha1").update(NAMESPACE).update(key).digest().subarray(0, 16);
  bytes[6] = (bytes[6]! & 0x0f) | 0x50;
  bytes[8] = (bytes[8]! & 0x3f) | 0x80;
  const hex = bytes.toString("hex");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}
export function seedDate(date: string, offset = 0) {
  const value = new Date(`${date}T00:00:00.000Z`);
  value.setUTCDate(value.getUTCDate() + offset);
  return value;
}
export function mondayOf(date: Date) {
  const value = new Date(date);
  value.setUTCDate(value.getUTCDate() - ((value.getUTCDay() + 6) % 7));
  return value;
}
export function databaseFingerprint(connection: string) {
  const url = new URL(connection);
  return createHash("sha256").update(`${url.protocol}//${url.username}@${url.host}${url.pathname}`).digest("hex");
}
export function seedConfig(args = process.argv.slice(2)) {
  const date = process.env.SEED_REFERENCE_DATE ?? toBusinessDateString(new Date());
  if (!isValidDateOnly(date)) throw new Error("SEED_REFERENCE_DATE harus YYYY-MM-DD yang valid.");
  const option = (name: string) => args.find(arg => arg.startsWith(`${name}=`))?.slice(name.length + 1);
  return { date, apply: args.includes("--apply"), reset: args.includes("--reset"),
    expectedFingerprint: option("--database"), expectedSnapshot: option("--snapshot"), assetsPath: option("--assets") };
}
export const seedAssetSchema = z.object({
  id: z.string().uuid(), driveFileId: z.string().trim().min(1), driveFolderId: z.string().trim().min(1),
  purpose: z.enum(["REPORT_PHOTO", "SITE_MANAGER_REPORT_PHOTO", "PAYMENT_PROOF", "EXPENSE_PROOF"]),
  fileName: z.string().min(1), mimeType: z.string().startsWith("image/"), sizeBytes: z.number().int().positive(),
});
export type SeedAsset = z.infer<typeof seedAssetSchema>;
