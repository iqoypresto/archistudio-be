import { readFileSync } from "node:fs";
import type { Prisma } from "@prisma/client";
import { describe, expect, it, vi } from "vitest";
import { resetSeedTables } from "../prisma/seed/seed-reset.repository.js";

describe("Reset seluruh tabel aplikasi mengikuti relasi Prisma", () => {
  it("mencakup setiap model schema target dan menghapus child sebelum parent", async () => {
    const schema = readFileSync("prisma/schema.prisma", "utf8");
    const models = [...schema.matchAll(/^model (\w+) \{/gm)].map(match => match[1]!);
    const calls: string[] = [];
    const tx = Object.fromEntries(models.map(model => [model[0]!.toLowerCase() + model.slice(1), {
      deleteMany: vi.fn(async () => { calls.push(model); return { count: 0 }; }),
    }]));
    const execute = vi.fn(async (sql: Prisma.Sql) => {
      if (sql.sql.includes("drive_storage_jobs")) calls.push("DriveStorageJob");
      else if (sql.sql.includes("drive_folders")) calls.push("DriveFolder");
      else throw new Error("Unexpected reset SQL");
      return 0;
    });
    await resetSeedTables({ ...tx, $executeRaw: execute } as unknown as Prisma.TransactionClient);
    expect(calls.slice().sort()).toEqual(models.slice().sort());
    const edges = [...schema.matchAll(/^model (\w+) \{([\s\S]*?)^\}/gm)]
      .flatMap(model => [...model[2]!.matchAll(/^\s*\w+\s+(\w+)\??\s+@relation\([^\n]*fields:/gm)]
        .map(relation => [model[1]!, relation[1]!] as const));
    for (const [child, parent] of edges) {
      expect(calls.indexOf(child), `${child} before ${parent}`).toBeLessThan(calls.indexOf(parent));
    }
  });
});
