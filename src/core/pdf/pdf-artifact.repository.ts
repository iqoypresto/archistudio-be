import { Prisma } from "@prisma/client";
import { prisma } from "../config/prisma.client.js";

export interface PdfArtifactRow { key: string; driveFileId: string | null; sizeBytes: number; sessionUriCiphertext: string | null; expiresAt: Date }
const SELECT = Prisma.sql`key, drive_file_id AS "driveFileId", size_bytes AS "sizeBytes",
  session_uri_ciphertext AS "sessionUriCiphertext", expires_at AS "expiresAt"`;

export class PdfArtifactRepository {
  static async find(key: string) {
    const rows = await prisma.$queryRaw<PdfArtifactRow[]>(Prisma.sql`SELECT ${SELECT} FROM pdf_artifacts WHERE key = ${key}`);
    return rows[0] ?? null;
  }
  static async reserve(key: string, size: number, ciphertext: string) {
    await prisma.$executeRaw(Prisma.sql`INSERT INTO pdf_artifacts
      (key, size_bytes, session_uri_ciphertext, expires_at) VALUES (${key}, ${size}, ${ciphertext}, now())`);
  }
  static async complete(key: string, id: string) {
    await prisma.$executeRaw(Prisma.sql`UPDATE pdf_artifacts SET drive_file_id = ${id}, session_uri_ciphertext = NULL,
      expires_at = now() + interval '7 days' WHERE key = ${key}`);
  }
  static async remove(key: string) {
    await prisma.$executeRaw(Prisma.sql`DELETE FROM pdf_artifacts WHERE key = ${key}`);
  }
  static expired(limit = 2) {
    return prisma.$queryRaw<PdfArtifactRow[]>(Prisma.sql`SELECT ${SELECT} FROM pdf_artifacts WHERE expires_at <= now() ORDER BY expires_at LIMIT ${limit}`);
  }
}
