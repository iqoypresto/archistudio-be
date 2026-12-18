import { storageRootId } from "../../src/core/storage/drive-folder.constants.js";

export interface StorageOptions { apply: boolean; root: string; log?: string; flags: Set<string> }
export function storageOptions(args: string[], extra: string[] = []): StorageOptions {
  const flags = new Set<string>(); let log: string | undefined; let expectedRoot: string | undefined;
  for (let i = 0; i < args.length; i += 1) {
    const argument = args[i]!;
    if (argument === "--log" || argument === "--root") {
      const value = args[++i];
      if (!value || value.startsWith("--")) throw new Error(`Missing value: ${argument}`);
      if (argument === "--log") log = value; else expectedRoot = value;
    } else if (["--apply", "--dry-run", ...extra].includes(argument)) flags.add(argument);
    else throw new Error(`Unknown option: ${argument}`);
  }
  if (flags.has("--apply") && flags.has("--dry-run")) throw new Error("Choose --apply or --dry-run");
  const root = storageRootId(), apply = flags.has("--apply");
  if (apply && expectedRoot !== root) throw new Error("Apply requires --root matching the configured canonical root ID");
  return { apply, root, log, flags };
}
