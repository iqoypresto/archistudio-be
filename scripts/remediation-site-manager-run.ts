import "dotenv/config";
import { spawn } from "node:child_process";
import path from "node:path";
import { prisma } from "../src/configs/prisma-client.config.js";
import { hashPassword } from "../src/utils/auth/bcrypt.util.js";

async function main() {
  const manager = await prisma.user.findFirst({
    where: { role: "SITE_MANAGER", isActive: true },
    select: { id: true, passwordHash: true },
  });
  if (!manager) throw new Error("No active Site Manager test account exists.");
  const password = process.env.SEED_DEFAULT_PASSWORD || "ArchiStudio2026!";
  await prisma.user.update({ where: { id: manager.id }, data: { passwordHash: await hashPassword(password) } });
  try {
    const frontendDir = path.resolve("../fe");
    const result = await new Promise<number>((resolve, reject) => {
      const child = spawn(process.execPath, ["scripts/remediation-lighthouse.mjs"], {
        cwd: frontendDir, stdio: "inherit", env: { ...process.env, RETEST_ROLE_FILTER: "SITE_MANAGER" },
      });
      child.on("error", reject);
      child.on("exit", (code) => resolve(code ?? 1));
    });
    if (result !== 0) throw new Error(`Site Manager Lighthouse exited with ${result}`);
  } finally {
    await prisma.user.update({ where: { id: manager.id }, data: { passwordHash: manager.passwordHash } });
    await prisma.$disconnect();
  }
}

main().catch((error: unknown) => { process.stderr.write(String(error) + "\n"); process.exitCode = 1; });
