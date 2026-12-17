import { AUTH_COOKIES } from "../src/core/security/cookie.util.js";
import { ProjectStatus, Role } from "@prisma/client";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { app } from "../src/app.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { ProjectService } from "../src/workspaces/office/projects/project.service.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { signAccessToken } from "../src/core/security/jwt.util.js";
import { invokeApp } from "./helpers/invoke-app.helper.js";
import { mockProjectAccessMeta } from "./helpers/project-access-meta.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {} }));

interface ApiEnvelope<T = unknown> {
  success: boolean;
  data?: T;
  statusCounts?: { all: number; PERSIAPAN: number; BERJALAN: number; SELESAI: number };
  error?: { code: string; message: string };
}

const ownerActor: AuthenticatedUser = { id: "u-owner", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const adminActor: AuthenticatedUser = { id: "u-admin", role: Role.ADMIN, username: "admin", name: "Admin", jobTitle: "Admin" };

const authHeader = (actor: AuthenticatedUser) => ({
  Cookie: `${AUTH_COOKIES.access}=${signAccessToken({
    sid: "a".repeat(64),
    sub: actor.id,
    role: actor.role,
    username: actor.username,
    name: actor.name,
    jobTitle: actor.jobTitle,
  })}`,
});

function makeProject(overrides?: Partial<{ id: string; status: ProjectStatus; completedAt: Date | null }>) {
  const now = new Date("2026-12-17T00:00:00.000Z");
  return {
    id: overrides?.id ?? "proj-1",
    code: "VLA01",
    name: "Villa Ubud",
    location: "Ubud",
    clientName: "PT Graha",
    startDate: new Date("2026-01-01T00:00:00.000Z"),
    endDate: null,
    status: overrides?.status ?? ProjectStatus.BERJALAN,
    timezone: "Asia/Jakarta",
    routineHolidays: [0],
    completedAt: overrides?.completedAt ?? null,
    createdAt: now,
    updatedAt: now,
  };
}

describe("CR-06.9 — Penghapusan Archive Project & Siklus 3 Status Project", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    mockProjectAccessMeta({
      name: "Villa Ubud",
      location: "Ubud",
      clientName: "PT Graha",
      routineHolidays: [0],
    });
  });

  it("endpoint archive lama (/archive, /:id/complete, /:id/archive, /:id/restore) mengembalikan 404", async () => {
    vi.spyOn(ProjectRepository, "findById").mockResolvedValue(null);
    const headers = authHeader(ownerActor);
    const [listRes, completeRes, archiveRes, restoreRes] = await Promise.all([
      invokeApp<ApiEnvelope>(app, { method: "GET", path: "/api/v1/office/projects/archive", headers }),
      invokeApp<ApiEnvelope>(app, { method: "POST", path: "/api/v1/office/projects/proj-1/complete", headers }),
      invokeApp<ApiEnvelope>(app, { method: "POST", path: "/api/v1/office/projects/proj-1/archive", headers }),
      invokeApp<ApiEnvelope>(app, {
        method: "POST",
        path: "/api/v1/office/projects/proj-1/restore",
        headers,
        body: { status: "BERJALAN" },
      }),
    ]);
    expect([listRes.status, completeRes.status, archiveRes.status, restoreRes.status]).toEqual([404, 404, 404, 404]);
  });

  it("GET /office/projects menampilkan 3 status & statusCounts { all, PERSIAPAN, BERJALAN, SELESAI }", async () => {
    const listSpy = vi.spyOn(ProjectRepository, "findManyAndCount").mockResolvedValue([
      [makeProject({ id: "p-1", status: ProjectStatus.BERJALAN }), makeProject({ id: "p-2", status: ProjectStatus.SELESAI })],
      2,
    ]);
    vi.spyOn(ProjectRepository, "countByStatus").mockResolvedValue({
      all: 4,
      PERSIAPAN: 1,
      BERJALAN: 2,
      SELESAI: 1,
    });

    const res = await invokeApp<ApiEnvelope<Array<{ id: string; status: string }>>>(app, {
      method: "GET",
      path: "/api/v1/office/projects?status=SELESAI",
      headers: authHeader(adminActor),
    });

    expect(res.status).toBe(200);
    expect(listSpy).toHaveBeenCalledWith(expect.objectContaining({ status: ProjectStatus.SELESAI }));
    expect(res.body.statusCounts).toEqual({ all: 4, PERSIAPAN: 1, BERJALAN: 2, SELESAI: 1 });
  });

  it("PATCH /:id — OWNER dapat menandai SELESAI (isi completedAt); ADMIN ditolak 403 FORBIDDEN", async () => {
    const now = new Date("2026-12-17T08:00:00.000Z");
    const updateSpy = vi.spyOn(ProjectRepository, "update").mockResolvedValue(
      makeProject({ status: ProjectStatus.SELESAI, completedAt: now }),
    );

    const updated = await ProjectService.updateProject(ownerActor, "proj-1", { status: ProjectStatus.SELESAI }, now);
    expect(updated.status).toBe(ProjectStatus.SELESAI);
    expect(updateSpy).toHaveBeenCalledWith("proj-1", expect.objectContaining({ status: ProjectStatus.SELESAI, completedAt: now }));

    const adminRes = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/projects/proj-1",
      headers: authHeader(adminActor),
      body: { status: "SELESAI" },
    });
    expect(adminRes.status).toBe(403);
    expect(adminRes.body.error?.code).toBe("FORBIDDEN");
    expect(adminRes.body.error?.message).toBe("Hanya Owner yang dapat menandai project selesai.");
  });

  it("PATCH /:id — proyek SELESAI: OWNER reopen (termasuk routineHolidays urutan beda); edit field lain ditolak 422", async () => {
    mockProjectAccessMeta({
      status: ProjectStatus.SELESAI, name: "Villa Ubud", location: "Ubud", clientName: "PT Graha", routineHolidays: [0, 6],
    });
    const updateSpy = vi.spyOn(ProjectRepository, "update").mockResolvedValue(
      makeProject({ status: ProjectStatus.BERJALAN, completedAt: null }),
    );

    const reopenRes = await invokeApp<ApiEnvelope<{ status: string }>>(app, {
      method: "PATCH", path: "/api/v1/office/projects/proj-1", headers: authHeader(ownerActor),
      body: { status: "BERJALAN", routineHolidays: [6, 0] },
    });
    expect(reopenRes.status).toBe(200);
    expect(updateSpy).toHaveBeenCalledWith("proj-1", { status: ProjectStatus.BERJALAN, completedAt: null });

    const editFieldRes = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH", path: "/api/v1/office/projects/proj-1", headers: authHeader(ownerActor),
      body: { status: "BERJALAN", name: "Nama Baru" },
    });
    expect(editFieldRes.status).toBe(422);
    expect(editFieldRes.body.error?.code).toBe("PROJECT_ALREADY_COMPLETED");

    const editHolidayRes = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH", path: "/api/v1/office/projects/proj-1", headers: authHeader(ownerActor),
      body: { status: "BERJALAN", routineHolidays: [0, 5] },
    });
    expect(editHolidayRes.status).toBe(422);
    expect(editHolidayRes.body.error?.code).toBe("PROJECT_ALREADY_COMPLETED");
  });

  it("PATCH /:id — proyek SELESAI: ADMIN reopen ditolak 403; ADMIN edit field ditolak 422", async () => {
    mockProjectAccessMeta({ status: ProjectStatus.SELESAI });
    const headers = authHeader(adminActor);

    const reopenRes = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/projects/proj-1",
      headers,
      body: { status: "PERSIAPAN" },
    });
    expect(reopenRes.status).toBe(403);
    expect(reopenRes.body.error?.message).toBe("Hanya Owner yang dapat membuka kembali project yang sudah selesai.");

    const editRes = await invokeApp<ApiEnvelope>(app, {
      method: "PATCH",
      path: "/api/v1/office/projects/proj-1",
      headers,
      body: { name: "Ubah Admin" },
    });
    expect(editRes.status).toBe(422);
    expect(editRes.body.error?.code).toBe("PROJECT_ALREADY_COMPLETED");
  });

  it("POST /office/projects tetap menolak status SELESAI saat pembuatan awal (422)", async () => {
    const res = await invokeApp<ApiEnvelope>(app, {
      method: "POST",
      path: "/api/v1/office/projects",
      headers: authHeader(ownerActor),
      body: {
        code: "VLA99",
        name: "Villa Selesai Langsung",
        location: "Ubud",
        clientName: "PT Test",
        startDate: "2026-11-01",
        status: "SELESAI",
      },
    });
    expect(res.status).toBe(422);
    expect(res.body.error?.code).toBe("VALIDATION_ERROR");
  });
});
