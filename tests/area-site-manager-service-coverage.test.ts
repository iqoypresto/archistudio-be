import { afterEach, describe, expect, it, vi } from "vitest";
import { ProjectStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { UserRepository } from "../src/workspaces/office/members/user.repository.js";
import { AreaRepository } from "../src/shared/projects/area.repository.js";
import { AreaSiteManagerRepository } from "../src/shared/projects/area-site-manager.repository.js";
import { AreaSiteManagerService } from "../src/workspaces/office/projects/area-site-manager.service.js";

const actor: AuthenticatedUser = { id: "owner-1", role: Role.OWNER, username: "owner", name: "Owner", jobTitle: "Owner" };
const area = { id: "area-1", project: { status: ProjectStatus.BERJALAN } };
const manager = { id: "sm-1", role: Role.SITE_MANAGER, isActive: true };
const dto = { siteManagerId: "sm-1", effectiveStartDate: "2030-01-03" };
const current = (siteManagerId: string, startDate = "2030-01-01") => ({
  id: "assignment-1", siteManagerId, startDate: new Date(`${startDate}T00:00:00.000Z`),
});

afterEach(() => vi.restoreAllMocks());

describe("AreaSiteManagerService coverage", () => {
  it("menolak role yang bukan Owner/Admin sebelum membaca area", async () => {
    const findArea = vi.spyOn(AreaRepository, "findById");
    await expect(AreaSiteManagerService.assign({ ...actor, role: Role.SITE_MANAGER }, "area-1", dto))
      .rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(findArea).not.toHaveBeenCalled();
  });

  it("menolak area yang tidak ada atau sudah selesai", async () => {
    vi.spyOn(AreaRepository, "findById").mockResolvedValueOnce(null).mockResolvedValueOnce({
      ...area, project: { status: ProjectStatus.SELESAI },
    } as never);
    await expect(AreaSiteManagerService.assign(actor, "missing", dto)).rejects.toMatchObject({ code: "RESOURCE_NOT_FOUND" });
    await expect(AreaSiteManagerService.assign(actor, "area-1", dto)).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
  });

  it("menolak akun nonaktif atau akun dengan role yang bukan Site Manager", async () => {
    vi.spyOn(AreaRepository, "findById").mockResolvedValue(area as never);
    const findUser = vi.spyOn(UserRepository, "findById").mockResolvedValueOnce({ ...manager, isActive: false } as never)
      .mockResolvedValueOnce({ ...manager, role: Role.ADMIN } as never);
    await expect(AreaSiteManagerService.assign(actor, "area-1", dto)).rejects.toMatchObject({ code: "FORBIDDEN" });
    await expect(AreaSiteManagerService.assign(actor, "area-1", dto)).rejects.toMatchObject({ code: "FORBIDDEN" });
    expect(findUser).toHaveBeenCalledTimes(2);
  });

  it("menolak tanggal mulai yang tidak melewati tanggal assignment aktif", async () => {
    vi.spyOn(AreaRepository, "findById").mockResolvedValue(area as never);
    vi.spyOn(UserRepository, "findById").mockResolvedValue(manager as never);
    vi.spyOn(AreaSiteManagerRepository, "findActiveForArea").mockResolvedValue(current("sm-old", "2030-01-03") as never);

    await expect(AreaSiteManagerService.assign(actor, "area-1", {
      ...dto, effectiveStartDate: "2030-01-03",
    })).rejects.toMatchObject({ code: "INVALID_ASSIGNMENT_DATE" });
  });

  it("menolak penugasan ulang Site Manager yang sama", async () => {
    vi.spyOn(AreaRepository, "findById").mockResolvedValue(area as never);
    vi.spyOn(UserRepository, "findById").mockResolvedValue(manager as never);
    vi.spyOn(AreaSiteManagerRepository, "findActiveForArea").mockResolvedValue(current("sm-1") as never);

    await expect(AreaSiteManagerService.assign(actor, "area-1", dto)).rejects.toMatchObject({ code: "CONFLICT" });
  });

  it("mengganti assignment sebelumnya sejak sehari sebelum tanggal efektif", async () => {
    vi.spyOn(AreaRepository, "findById").mockResolvedValue(area as never);
    vi.spyOn(UserRepository, "findById").mockResolvedValue(manager as never);
    vi.spyOn(AreaSiteManagerRepository, "findActiveForArea").mockResolvedValue(current("sm-old") as never);
    const replace = vi.spyOn(AreaSiteManagerRepository, "replaceAssignment").mockResolvedValue({ id: "new-assignment" } as never);

    await AreaSiteManagerService.assign(actor, "area-1", dto);

    expect(replace).toHaveBeenCalledWith(expect.objectContaining({
      areaId: "area-1", currentId: "assignment-1", siteManagerId: "sm-1", assignedById: actor.id,
      endDate: new Date("2030-01-02T00:00:00.000Z"), startDate: new Date("2030-01-03T00:00:00.000Z"),
    }));
  });

  it("membuat assignment baru tanpa menutup assignment lama bila belum ada", async () => {
    vi.spyOn(AreaRepository, "findById").mockResolvedValue(area as never);
    vi.spyOn(UserRepository, "findById").mockResolvedValue(manager as never);
    vi.spyOn(AreaSiteManagerRepository, "findActiveForArea").mockResolvedValue(null);
    const replace = vi.spyOn(AreaSiteManagerRepository, "replaceAssignment").mockResolvedValue({ id: "new-assignment" } as never);

    await AreaSiteManagerService.assign(actor, "area-1", dto);

    expect(replace).toHaveBeenCalledWith(expect.objectContaining({
      areaId: "area-1", siteManagerId: "sm-1", assignedById: actor.id, endDate: undefined, currentId: undefined,
    }));
  });
});
