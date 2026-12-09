import { Prisma } from "@prisma/client";
import { ResponseError } from "../../core/errors/response-error.util.js";

/** Lock order: project SHARE -> area UPDATE -> upload parent UPDATE -> sorted file IDs. */
export async function lockSubmissionScope(tx: Prisma.TransactionClient, areaId: string) {
  const projects = await tx.$queryRaw<{ projectId: string }[]>(Prisma.sql`
    SELECT p.id AS "projectId" FROM projects p JOIN areas a ON a.project_id = p.id
    WHERE a.id = ${areaId} FOR SHARE OF p`);
  if (!projects[0]) return false;
  const areas = await tx.$queryRaw<{ id: string }[]>(Prisma.sql`
    SELECT id FROM areas WHERE id = ${areaId} AND project_id = ${projects[0].projectId} FOR UPDATE`);
  if (!areas.length) throw new ResponseError("CONFLICT", "Area telah berubah. Coba kembali.");
  return true;
}
