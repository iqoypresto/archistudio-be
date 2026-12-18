import { randomUUID } from "node:crypto";
import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.client.js";

export class RuntimeLeaseRepository {
  static async claim(key: string, milliseconds: number): Promise<string | null> {
    const token = randomUUID();
    const rows = await prisma.$queryRaw<{ token: string }[]>(Prisma.sql`
      INSERT INTO runtime_leases (key, token, expires_at) VALUES (${key}, ${token}, now() + ${milliseconds} * interval '1 millisecond')
      ON CONFLICT (key) DO UPDATE SET token = EXCLUDED.token, expires_at = EXCLUDED.expires_at
      WHERE runtime_leases.expires_at <= now() RETURNING token`);
    return rows[0]?.token ?? null;
  }

  static async release(key: string, token: string) {
    await prisma.runtimeLease.deleteMany({ where: { key, token } });
  }
  static async renew(key: string, token: string, milliseconds: number) {
    const count = await prisma.$executeRaw(Prisma.sql`UPDATE runtime_leases
      SET expires_at=now()+${milliseconds}*interval '1 millisecond' WHERE key=${key} AND token=${token} AND expires_at>now()`);
    return count === 1;
  }
}
