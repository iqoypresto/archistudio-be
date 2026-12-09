import assert from "node:assert/strict";
import { prisma } from "../src/core/config/prisma.client.js";
import { activeAssignmentDates } from "../src/shared/projects/active-assignment.helper.js";
import { ProjectReadRepository } from "../src/shared/projects/project-read.repository.js";
import { UploadImageRepository } from "../src/shared/uploads/upload-image.repository.js";

/** Read-only comparison of active project scope and existing image-result metadata. */
async function main() {
  const username = process.argv[2];
  if (!username) throw new Error("Usage: tsx scripts/check-supervisor-prisma-scope.ts <username>");
  const user = await prisma.user.findFirst({ where: { username, role: "SUPERVISOR", deletedAt: null }, select: { id: true } });
  if (!user) throw new Error("Supervisor tidak ditemukan.");
  const assignments = await prisma.areaAssignment.findMany({ where: {
    supervisorId: user.id, ...activeAssignmentDates(), area: { deletedAt: null,
      project: { deletedAt: null, archivedAt: null, status: { not: "SELESAI" } } },
  }, select: { areaId: true, area: { select: { projectId: true } } } });
  const expected = [...new Set(assignments.map(row => row.area.projectId))].sort();
  const [projects, count] = await ProjectReadRepository.findManyAndCount({ supervisorUserId: user.id, skip: 0, take: 100 });
  assert.deepEqual(projects.map(row => row.id).sort(), expected);
  assert.equal(count, expected.length);
  for (const project of projects) {
    const detail = await ProjectReadRepository.findById(project.id, user.id);
    assert.ok(detail);
    const allowed = assignments.filter(row => row.area.projectId === project.id).map(row => row.areaId).sort();
    assert.deepEqual(detail.areas.map(area => area.id).sort(), allowed);
  }
  const other = await prisma.project.findFirst({ where: { id: { notIn: expected }, deletedAt: null }, select: { id: true } });
  if (other) assert.equal(await ProjectReadRepository.findAccessMeta(other.id, user.id), null);
  const file = await prisma.storedFile.findFirst({ where: { uploadedById: user.id, status: "READY", imageResult: { isNot: null } },
    select: { id: true, sizeBytes: true, mimeType: true, fileName: true }, orderBy: { uploadedAt: "desc" } });
  if (file) {
    const image = await UploadImageRepository.find(file.id);
    assert.ok(image); assert.equal(image.sizeBytes, file.sizeBytes); assert.equal(image.mimeType, file.mimeType); assert.equal(image.fileName, file.fileName);
  }
  process.stdout.write(JSON.stringify({ username, projects: projects.length, areas: assignments.length,
    outsideScopeDenied: Boolean(other), imageMetadataChecked: Boolean(file), reconciled: true }, null, 2) + "\n");
}
main().catch(error => { process.stderr.write(`${error instanceof Error ? error.message : "Scope verification failed"}\n`); process.exitCode = 1; })
  .finally(() => prisma.$disconnect());
