import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  config: { date: "2026-12-13", apply: false, reset: false, expectedFingerprint: "", expectedSnapshot: "", assetsPath: undefined },
  snapshot: { users: [], projects: [], files: [] }, read: vi.fn(), readInTransaction: vi.fn(),
  transaction: vi.fn(), verify: vi.fn(), reset: vi.fn(), backup: vi.fn(), choose: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: { $transaction: mocks.transaction } }));
vi.mock("../src/core/config/env.config.js", () => ({ env: { DATABASE_URL: "postgresql://tenant:secret@localhost/db" } }));
vi.mock("node:fs/promises", () => ({ mkdir: vi.fn(), writeFile: mocks.backup }));
vi.mock("bcryptjs", () => ({ default: { hash: vi.fn().mockResolvedValue("hashed") } }));
vi.mock("../prisma/seed/seed-config.js", async original => ({
  ...await original<typeof import("../prisma/seed/seed-config.js")>(), seedConfig: () => mocks.config,
}));
vi.mock("../prisma/seed/seed-snapshot.repository.js", () => ({ seedSnapshot: mocks.read, readSeedSnapshot: mocks.readInTransaction }));
vi.mock("../prisma/seed/seed-asset.js", () => ({ seedAssets: vi.fn().mockResolvedValue([]),
  chooseSeedAssets: mocks.choose, verifySeedAssets: mocks.verify }));
vi.mock("../prisma/seed/seed-reset.repository.js", () => ({ resetSeedTables: mocks.reset }));
vi.mock("../prisma/seed/seed-foundation.repository.js", () => ({ createSeedFoundation: vi.fn() }));
vi.mock("../prisma/seed/seed-report.repository.js", () => ({ createSeedReports: vi.fn() }));
vi.mock("../prisma/seed/seed-finance.repository.js", () => ({ createSeedFinance: vi.fn() }));

import { runSeed, seedSnapshotHash } from "../prisma/seed/seed-runner.js";
import { databaseFingerprint } from "../prisma/seed/seed-config.js";
import type { SeedSnapshot } from "../prisma/seed/seed-snapshot.repository.js";

function approveArguments() {
  Object.assign(mocks.config, { apply: true, reset: true,
    expectedFingerprint: databaseFingerprint("postgresql://tenant:secret@localhost/db"),
    expectedSnapshot: seedSnapshotHash(mocks.snapshot as unknown as SeedSnapshot) });
}
describe("Batas reset seed (seluruh dependensi DB/Drive dimock)", () => {
  beforeEach(() => {
    vi.resetAllMocks();
    Object.assign(mocks.config, { apply: false, reset: false, expectedFingerprint: "", expectedSnapshot: "" });
    mocks.read.mockResolvedValue(mocks.snapshot);
    mocks.readInTransaction.mockResolvedValue(mocks.snapshot);
    mocks.choose.mockReturnValue({ daily: [], manager: [], expense: [], payment: [] });
    vi.spyOn(process.stdout, "write").mockReturnValue(true);
    vi.stubEnv("SEED_REFERENCE_DATE", "2026-12-13");
  });
  afterEach(() => { vi.restoreAllMocks(); vi.unstubAllEnvs(); });
  it("preview tidak memverifikasi Drive, mencadangkan, atau memanggil transaksi reset", async () => {
    await runSeed();
    expect(mocks.verify).not.toHaveBeenCalled();
    expect(mocks.backup).not.toHaveBeenCalled();
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("apply tanpa konfirmasi reset/fingerprint/snapshot tidak boleh menghapus data", async () => {
    mocks.config.apply = true;
    await expect(runSeed()).rejects.toThrow("Reset memerlukan");
    expect(mocks.transaction).not.toHaveBeenCalled();
  });
  it("Drive yang tidak dapat diverifikasi membatalkan sebelum backup/reset", async () => {
    approveArguments();
    mocks.verify.mockRejectedValue(new Error("Drive tidak tersedia"));
    await expect(runSeed()).rejects.toThrow("Drive tidak tersedia");
    expect(mocks.transaction).not.toHaveBeenCalled();
    expect(mocks.reset).not.toHaveBeenCalled();
  });
  it("database yang berubah setelah preview membatalkan sebelum deleteMany", async () => {
    approveArguments();
    mocks.readInTransaction.mockResolvedValue({ ...mocks.snapshot, users: [{ id: "new-user" }] });
    mocks.transaction.mockImplementation((callback: (tx: unknown) => Promise<unknown>) => callback({}));
    await expect(runSeed()).rejects.toThrow("Database berubah");
    expect(mocks.backup).toHaveBeenCalledTimes(2);
    expect(mocks.reset).not.toHaveBeenCalled();
  });
});
