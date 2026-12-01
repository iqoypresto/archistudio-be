import { app } from "./app.js";
import { env } from "./configs/env.config.js";
import { logger } from "./configs/logger.config.js";
import { prisma } from "./configs/prisma-client.config.js";

const server = app.listen(env.PORT, () => {
  logger.info(`ArchiStudio Backend berjalan pada port ${env.PORT} (${env.NODE_ENV})`);
});

function closeServer(signal: string): void {
  logger.info(`Menerima ${signal}; menutup server dan koneksi database.`);
  server.close(() => {
    void prisma.$disconnect().finally(() => process.exit(0));
  });
}

process.once("SIGTERM", () => closeServer("SIGTERM"));
process.once("SIGINT", () => closeServer("SIGINT"));
