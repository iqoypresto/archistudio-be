import { mkdtemp, readFile, unlink, rmdir } from "node:fs/promises";
import { join } from "node:path";
import { tmpdir } from "node:os";
import { describe, expect, it } from "vitest";
import { StorageJournal } from "../scripts/drive-migration/journal.js";

describe("Concurrent migration intent logging", () => {
  it("serializes complete NDJSON records and reloads them for recovery", async () => {
    const directory = await mkdtemp(join(tmpdir(), "drive-journal-test-"));
    const path = join(directory, "run.ndjson");
    let journal: StorageJournal | undefined;
    try {
      journal = await StorageJournal.open(path);
      await Promise.all(Array.from({ length: 6 }, (_, index) => journal!.write({ root: "root", storedFileId: String(index), driveFileId: `file-${index}`, action: "move", result: "intent", sourceParentIds: ["root"], targetFolderId: "target" })));
      await journal.close(); journal = undefined;
      const lines = (await readFile(path, "utf8")).trim().split("\n").map(line => JSON.parse(line) as { storedFileId: string });
      expect(lines.map(line => line.storedFileId)).toEqual(["0", "1", "2", "3", "4", "5"]);
      journal = await StorageJournal.open(path); expect(journal.previous).toHaveLength(6);
    } finally { await journal?.close(); await unlink(path).catch(() => undefined); await rmdir(directory); }
  });
});
