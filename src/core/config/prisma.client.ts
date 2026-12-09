import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@prisma/client";
import { env } from "./env.config.js";
import { logger } from "./logger.config.js";

const globalForPrisma = globalThis as unknown as {
  prisma?: PrismaClient;
  adapter?: PrismaPg;
};

const adapter = globalForPrisma.adapter ?? new PrismaPg(
  {
    connectionString: env.DATABASE_URL,
    max: env.PG_POOL_MAX,
    statement_timeout: 10_000,
    idleTimeoutMillis: env.PG_POOL_IDLE_TIMEOUT_MS,
    connectionTimeoutMillis: env.PG_POOL_CONNECTION_TIMEOUT_MS,
    application_name: "archistudio-api",
    ...(env.NODE_ENV === "production" ? { ssl: { rejectUnauthorized: true } } : {}),
  },
  {
    onPoolError: (error) => logger.error("PostgreSQL pool error", { message: error.message }),
    onConnectionError: (error) => logger.error("PostgreSQL connection error", { message: error.message }),
  },
);

/** Satu adapter dan pool bounded per proses, dipakai ulang oleh seluruh request. */
export const prisma = globalForPrisma.prisma ?? new PrismaClient({ adapter });

if (env.NODE_ENV !== "production") {
  globalForPrisma.prisma = prisma;
  globalForPrisma.adapter = adapter;
}
