import { describe, expect, it } from "vitest";
import { CommsDirection, ProjectStatus, Role } from "@prisma/client";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { AreaValidation } from "../src/shared/projects/area.validation.js";
import { assertCanManageArea, assertProjectMutable, formatArea, type RawAreaItem } from "../src/shared/projects/area.helper.js";
import { assertCommsMutationAccess, assertCommsProjectMutable, assertCommsRoleAccess, formatCommsEntry, type RawCommsEntry } from "../src/shared/projects/comms.helper.js";
import { CommsValidation } from "../src/shared/projects/comms.validation.js";
import { assertDrawingProjectMutable, assertOwnerDrawingAction, formatDrawingItem, type RawDrawingRecord } from "../src/shared/projects/drawing.helper.js";
import { DrawingValidation } from "../src/shared/projects/drawing.validation.js";
import { buildSearchFilter } from "../src/shared/projects/project-query.helper.js";
import { assertOwnerProjectAction, assertProjectNotCompleted, isProjectCompleted } from "../src/shared/projects/project.helper.js";
import { ProjectValidation } from "../src/shared/projects/project.validation.js";

const projectId = "9c63b00c-0c4e-4ac0-9391-71aa5cb8dce1";
const fileId = "45fce1e2-f200-48d8-b33f-3deca4c529f3";
const date = new Date("2026-12-21T00:00:00.000Z");
const actor = (role: Role): AuthenticatedUser => ({
  id: "user-1", role, username: "owner", name: "User", jobTitle: role,
});

describe("Shared project helper coverage", () => {
  it("membentuk search filter kosong atau pada empat kolom project", () => {
    expect(buildSearchFilter()).toEqual({});
    expect(buildSearchFilter("")).toEqual({});
    expect(buildSearchFilter("Villa")).toEqual({ OR: [
      { name: { contains: "Villa", mode: "insensitive" } },
      { code: { contains: "Villa", mode: "insensitive" } },
      { location: { contains: "Villa", mode: "insensitive" } },
      { clientName: { contains: "Villa", mode: "insensitive" } },
    ] });
  });

  it("menjaga aturan project selesai dan aksi owner", () => {
    expect(isProjectCompleted({ status: ProjectStatus.SELESAI })).toBe(true);
    expect(isProjectCompleted({ status: ProjectStatus.BERJALAN })).toBe(false);
    expect(() => assertOwnerProjectAction(actor(Role.OWNER), "owner only")).not.toThrow();
    expect(() => assertOwnerProjectAction(actor(Role.ADMIN), "owner only")).toThrow("owner only");
    expect(() => assertProjectNotCompleted({ status: ProjectStatus.BERJALAN })).not.toThrow();
    expect(() => assertProjectNotCompleted({ status: ProjectStatus.SELESAI }, "read only")).toThrow("read only");
  });

  it("memformat area dan membatasi mutasi area ke role yang benar", () => {
    const raw = {
      id: "area-1", projectId, code: "A-1", name: "Struktur", createdAt: date, updatedAt: date,
      assignments: [], siteManagerAssignments: [],
    } as unknown as RawAreaItem;
    expect(formatArea(raw)).toMatchObject({ activeAssignment: null, activeSiteManagerAssignment: null });
    for (const role of [Role.OWNER, Role.ADMIN]) expect(() => assertCanManageArea(actor(role), "manage")).not.toThrow();
    for (const role of [Role.SITE_MANAGER, Role.SUPERVISOR]) expect(() => assertCanManageArea(actor(role), "manage")).toThrow("manage");
    expect(() => assertProjectMutable()).not.toThrow();
    expect(() => assertProjectMutable({ status: ProjectStatus.BERJALAN })).not.toThrow();
    expect(() => assertProjectMutable({ status: ProjectStatus.SELESAI })).toThrow("Project sudah berstatus selesai");
  });

  it("memformat Comms dengan lampiran opsional serta memeriksa izin baca/tulis", () => {
    for (const role of [Role.OWNER, Role.ADMIN, Role.SITE_MANAGER, Role.SUPERVISOR]) {
      expect(() => assertCommsRoleAccess(actor(role))).not.toThrow();
    }
    expect(() => assertCommsRoleAccess(actor("UNKNOWN" as Role))).toThrow("akses ke modul Comms");
    for (const role of [Role.OWNER, Role.ADMIN]) expect(() => assertCommsMutationAccess(actor(role))).not.toThrow();
    expect(() => assertCommsMutationAccess(actor(Role.SITE_MANAGER))).toThrow("Hanya Owner atau Admin");
    expect(() => assertCommsProjectMutable({ status: ProjectStatus.BERJALAN })).not.toThrow();
    expect(() => assertCommsProjectMutable({ status: ProjectStatus.SELESAI })).toThrow("baca saja");

    const raw = {
      id: "comms-1", projectId, direction: CommsDirection.INBOUND, entryDate: date, subject: "Koordinasi", note: null,
      attachmentStoredFileId: fileId, attachment: { fileName: "minutes.pdf", mimeType: "application/pdf", sizeBytes: 100, uploadedAt: date },
      createdById: "user-1", updatedById: null, createdBy: { id: "user-1", name: "User", role: Role.OWNER },
      updatedBy: null, createdAt: date, updatedAt: date,
    } as unknown as RawCommsEntry;
    expect(formatCommsEntry(raw)).toMatchObject({
      entryDate: "2026-12-21", attachmentName: "minutes.pdf", attachmentContentPath: `/files/${fileId}/content`, updatedBy: null,
    });
    expect(formatCommsEntry({ ...raw, attachment: null, attachmentStoredFileId: null }).attachmentContentPath).toBeNull();
  });

  it("memformat Drawing dan menerapkan izin owner serta status project", () => {
    expect(() => assertOwnerDrawingAction(actor(Role.OWNER), "owner only")).not.toThrow();
    expect(() => assertOwnerDrawingAction(actor(Role.ADMIN), "owner only")).toThrow("owner only");
    expect(() => assertDrawingProjectMutable({ status: ProjectStatus.BERJALAN })).not.toThrow();
    expect(() => assertDrawingProjectMutable({ status: ProjectStatus.SELESAI })).toThrow("baca saja");
    expect(formatDrawingItem({
      id: "drawing-1", projectId, storedFileId: fileId, archivedAt: null,
      storedFile: { fileName: "drawing.pdf", mimeType: "application/pdf", sizeBytes: 512, uploadedAt: date },
    } as unknown as RawDrawingRecord)).toMatchObject({
      fileName: "drawing.pdf", sizeBytes: 512, contentPath: `/files/${fileId}/content`, archivedAt: null,
    });
  });

  it("memvalidasi project, area, Comms, dan Drawing termasuk default dan batas kalender", () => {
    const project = ProjectValidation.BODY.create.safeParse({
      code: " vla_01 ", name: " Villa ", location: " Bali ", clientName: " Client ", startDate: "2026-12-01",
    });
    expect(project.success && project.data).toMatchObject({
      code: "VLA_01", name: "Villa", status: ProjectStatus.PERSIAPAN, timezone: "Asia/Jakarta", routineHolidays: [0],
    });
    expect(ProjectValidation.BODY.create.safeParse({
      code: "X", name: "P", location: "Bali", clientName: "Client", startDate: "2026-12-02", endDate: "2026-12-01",
    }).success).toBe(false);
    expect(ProjectValidation.BODY.update.safeParse({}).success).toBe(false);
    expect(ProjectValidation.BODY.update.safeParse({ status: ProjectStatus.SELESAI }).success).toBe(true);
    expect(ProjectValidation.QUERY.getProjects.parse({})).toMatchObject({ page: 1, pageSize: 10, sortBy: "createdAt", sortOrder: "desc" });

    expect(AreaValidation.BODY.create.safeParse({ code: " a-1 ", name: " Area ", initialSiteManagerId: "sm1", initialSupervisorId: "s1", startDate: "2026-12-01" }).success).toBe(true);
    expect(AreaValidation.BODY.create.safeParse({ code: " a-1 ", name: " Area ", initialSupervisorId: "s1", startDate: "2026-12-01" }).success).toBe(false);
    expect(AreaValidation.BODY.update.safeParse({}).success).toBe(false);
    expect(AreaValidation.BODY.assignSiteManager.safeParse({ siteManagerId: "sm1", effectiveStartDate: "2026-12-01" }).success).toBe(true);

    expect(CommsValidation.QUERY.list.parse({ attachmentsOnly: "true" }).attachmentsOnly).toBe(true);
    expect(CommsValidation.QUERY.list.parse({ attachmentsOnly: "false" }).attachmentsOnly).toBe(false);
    expect(CommsValidation.QUERY.list.safeParse({ dateFrom: "2026-12-02", dateTo: "2026-12-01" }).success).toBe(false);
    expect(CommsValidation.BODY.create.safeParse({ entryDate: "2026-12-01", direction: CommsDirection.OUTBOUND, subject: "Info", note: "" }).success).toBe(true);
    expect(CommsValidation.BODY.update.safeParse({}).success).toBe(false);

    expect(DrawingValidation.QUERY.list.parse({ includeArchived: "true" }).includeArchived).toBe(true);
    expect(DrawingValidation.QUERY.list.parse({ includeArchived: "false" }).includeArchived).toBe(false);
    expect(DrawingValidation.BODY.create.safeParse({ storedFileId: fileId }).success).toBe(true);
    expect(DrawingValidation.BODY.create.safeParse({ storedFileId: "bad" }).success).toBe(false);
  });
});
