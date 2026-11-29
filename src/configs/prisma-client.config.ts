import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { Pool, type PoolConfig } from "pg";
import { env } from "./env.config.js";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  pgPool?: Pool;
};

/** Membersihkan query params khusus Prisma agar koneksi pg.Pool berjalan mulus di Transaction Pooler. */
function buildPoolConfig(rawUrl: string): PoolConfig {
  const parsed = new URL(rawUrl);
  const isLocal = parsed.hostname === "localhost" || parsed.hostname === "127.0.0.1";
  parsed.searchParams.delete("pgbouncer");
  parsed.searchParams.delete("connection_limit");
  parsed.searchParams.delete("pool_timeout");

  return {
    connectionString: parsed.toString(),
    max: process.env.VERCEL ? 5 : 10,
    idleTimeoutMillis: 30_000,
    connectionTimeoutMillis: 15_000,
    allowExitOnIdle: true,
    ...(!isLocal ? { ssl: { rejectUnauthorized: false } } : {}),
  };
}

function createPrismaClient(): { prisma: PrismaClient; pool: Pool } {
  const pool = globalForPrisma.pgPool ?? new Pool(buildPoolConfig(env.DATABASE_URL));
  const adapter = new PrismaPg(pool);
  const client = new PrismaClient({ adapter });
  return { prisma: client, pool };
}

const instance = globalForPrisma.prisma
  ? { prisma: globalForPrisma.prisma, pool: globalForPrisma.pgPool }
  : createPrismaClient();

/** Singleton PrismaClient v6 dengan Driver Adapter pg (1 round-trip SQL di Transaction Pooler). */
export const prisma = instance.prisma;

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = instance.prisma;
  globalForPrisma.pgPool = instance.pool;
}
