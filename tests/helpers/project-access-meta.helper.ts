import { ProjectStatus } from "@prisma/client";
import { vi } from "vitest";
import { ProjectRepository } from "../../src/features/project/project.repository.js";
import type { ProjectAccessMeta } from "../../src/features/project/project.type.js";

export function mockProjectAccessMeta(overrides: Partial<ProjectAccessMeta> = {}) {
  const project: ProjectAccessMeta = {
    id: "proj-1",
    code: "VLA01",
    status: ProjectStatus.BERJALAN,
    archivedAt: null,
    timezone: "Asia/Jakarta",
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    endDate: null,
    ...overrides,
  };

  return vi.spyOn(ProjectRepository, "findAccessMeta").mockResolvedValue(project);
}
