import { vi } from "vitest";
import { Role } from "@prisma/client";
import { AUTH_COOKIES } from "../../src/core/security/cookie.util.js";
import { signAccessToken } from "../../src/core/security/jwt.util.js";
import { UploadRepository } from "../../src/shared/uploads/upload.repository.js";
export const AREA_ID = "11111111-1111-4111-8111-111111111111";
export const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
export const STORED_FILE_ID = "33333333-3333-4333-8333-333333333333";
export const SESSION_ID = "44444444-4444-4444-8444-444444444444";

export function fieldHeader(sub: string, role: Role, username: string, name: string, jobTitle: string) {
  const token = signAccessToken({
    sid: "a".repeat(64),
    sub,
    role,
    username,
    name,
    jobTitle,
  });
  return { Cookie: `${AUTH_COOKIES.access}=${token}` };
}

export function supHeader(sub = "sup-1") {
  return fieldHeader(sub, Role.SUPERVISOR, "sup1", "Budi Pengawas", "Supervisor");
}

export function siteManagerHeader(sub = "sm-1") {
  return fieldHeader(sub, Role.SITE_MANAGER, "sm1", "Budi Site Manager", "Site Manager");
}

export function mockArea(supervisorId: string, endDate: Date | null = null) {
  return vi.spyOn(UploadRepository, "findAreaWithAssignments").mockResolvedValue({
    id: AREA_ID,
    code: "QA-AREA",
    projectId: PROJECT_ID,
    project: { id: PROJECT_ID, code: "VLA01" },
    assignments: [
      {
        supervisorId,
        startDate: new Date("2026-11-01T00:00:00.000Z"),
        endDate,
      },
    ],
    siteManagerAssignments: [],
  });
}
