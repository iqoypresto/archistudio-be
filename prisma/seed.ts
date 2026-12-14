import "dotenv/config";
import { prisma } from "../src/core/config/prisma.client.js";
import { runSeed } from "./seed/seed-runner.js";

// Preview by default. Applying the reset is an explicit, separately approved operation.
runSeed().catch((error: unknown) => {
  process.stderr.write(`Seed gagal: ${error instanceof Error ? error.message : "Kesalahan tidak dikenal"}\n`);
  process.exitCode = 1;
}).finally(() => prisma.$disconnect());
