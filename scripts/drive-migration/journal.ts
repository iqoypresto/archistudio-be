import { open, readFile, type FileHandle } from "node:fs/promises";
import { resolve } from "node:path";
import { randomUUID } from "node:crypto";

export interface JournalEntry {
  root: string; storedFileId: string; driveFileId: string; action: "move" | "rename";
  result: string; sourceParentIds?: string[]; targetFolderId?: string; sourceName?: string; targetName?: string;
}
export class StorageJournal {
  private writes: Promise<void> = Promise.resolve();
  readonly runId = randomUUID();
  private constructor(private handle: FileHandle, readonly previous: JournalEntry[]) {}
  static async open(path: string): Promise<StorageJournal> {
    const target = resolve(path);
    const raw = await readFile(target, "utf8").catch((error: NodeJS.ErrnoException) => {
      if (error.code === "ENOENT") return ""; throw error;
    });
    // A truncated trailing entry must be inspected, never silently ignored.
    const previous = raw.split("\n").filter(Boolean).map(line => JSON.parse(line) as JournalEntry);
    return new StorageJournal(await open(target, "a", 0o600), previous);
  }
  write(entry: JournalEntry) {
    this.writes = this.writes.then(async () => {
      await this.handle.writeFile(`${JSON.stringify({ ...entry, runId: this.runId, at: new Date().toISOString() })}\n`);
      await this.handle.sync();
      this.previous.push(entry);
    });
    return this.writes;
  }
  close() { return this.handle.close(); }
}
