import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  supervisorAssignments: vi.fn(), managerAssignments: vi.fn(), project: vi.fn(), image: vi.fn(), upsertImage: vi.fn(),
}));
vi.mock("../src/core/config/prisma.client.js", () => ({ prisma: {
  areaAssignment: { findMany: mocks.supervisorAssignments }, siteManagerAssignment: { findMany: mocks.managerAssignments },
  project: { findFirst: mocks.project }, uploadImageResult: { findUnique: mocks.image, upsert: mocks.upsertImage },
} }));
import { ProjectReadRepository } from "../src/shared/projects/project-read.repository.js";
import { UploadImageRepository } from "../src/shared/uploads/upload-image.repository.js";

describe("Query Prisma Client untuk scope project dan metadata upload", () => {
  beforeEach(() => {
    vi.clearAllMocks(); vi.useFakeTimers({ toFake: ["Date"] }); vi.setSystemTime(new Date("2026-12-08T17:01:00Z"));
    mocks.supervisorAssignments.mockResolvedValue([{ areaId: "own-area" }]);
    mocks.managerAssignments.mockResolvedValue([{ areaId: "managed-area" }]);
    mocks.project.mockResolvedValue(null);
  });
  afterEach(() => vi.useRealTimers());
  it("scope SPV memakai predicate relasi bertanggal WIB langsung di query project", async () => {
    await ProjectReadRepository.findAccessMeta("project", "spv");
    expect(mocks.supervisorAssignments).not.toHaveBeenCalled();
    expect(mocks.project).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      areas: { some: { deletedAt: null, assignments: { some: { supervisorId: "spv",
        startDate: { lte: new Date("2026-12-09") }, OR: [{ endDate: null }, { endDate: { gte: new Date("2026-12-09") } }],
      } } } },
    }) }));
  });
  it("lookup tanpa hasil tetap mempertahankan syarat assignment SPV", async () => {
    await expect(ProjectReadRepository.findAccessMeta("project", "spv")).resolves.toBeNull();
    expect(mocks.project).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      areas: { some: expect.objectContaining({ assignments: { some: expect.objectContaining({ supervisorId: "spv" }) } }) },
    }) }));
  });
  it("scope Site Manager tetap memakai assignment miliknya tanpa mengambil ID area dahulu", async () => {
    await ProjectReadRepository.findAccessMeta("project", undefined, "sm");
    expect(mocks.supervisorAssignments).not.toHaveBeenCalled();
    expect(mocks.managerAssignments).not.toHaveBeenCalled();
    expect(mocks.project).toHaveBeenCalledWith(expect.objectContaining({ where: expect.objectContaining({
      areas: { some: expect.objectContaining({ siteManagerAssignments: { some: expect.objectContaining({ siteManagerId: "sm" }) } }) },
    }) }));
  });
  it("metadata hasil konversi gambar dibaca dengan model dan select minimal", async () => {
    const result = { sizeBytes: 100, mimeType: "image/jpeg", fileName: "foto.jpg", contentMd5: "md5" };
    mocks.image.mockResolvedValue(result);
    await expect(UploadImageRepository.find("file")).resolves.toEqual(result);
    expect(mocks.image).toHaveBeenCalledWith({ where: { storedFileId: "file" }, select: { sizeBytes: true, mimeType: true, fileName: true, contentMd5: true } });
  });
  it("metadata konversi disimpan sebagai upsert dengan kunci file yang sama", async () => {
    const result = { sizeBytes: 100, mimeType: "image/jpeg", fileName: "foto.jpg", contentMd5: "md5" };
    await UploadImageRepository.record("file", result);
    expect(mocks.upsertImage).toHaveBeenCalledWith({ where: { storedFileId: "file" }, create: { storedFileId: "file", ...result }, update: result, select: { storedFileId: true } });
  });
});
