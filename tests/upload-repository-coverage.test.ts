import { beforeEach, describe, expect, it, vi } from "vitest";
import { ProjectStatus, UploadSessionPhotoStatus } from "@prisma/client";

const db = vi.hoisted(() => ({
  reportFindFirst: vi.fn(),
  projectFindFirst: vi.fn(),
  payeeFindUnique: vi.fn(),
  areaFindFirst: vi.fn(),
  photoCount: vi.fn(),
}));

vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: {
    dailyReport: { findFirst: db.reportFindFirst },
    project: { findFirst: db.projectFindFirst },
    externalPayee: { findUnique: db.payeeFindUnique },
    area: { findFirst: db.areaFindFirst },
    reportUploadSessionPhoto: { count: db.photoCount },
  },
}));

import { UploadRepository } from "../src/shared/uploads/upload.repository.js";

beforeEach(() => {
  for (const mock of Object.values(db)) mock.mockReset();
});

describe("UploadRepository", () => {
  it("loads submitted report folder context and checks submitted report existence", async () => {
    const context = { id: "report-1", reportDate: new Date("2026-12-01"), area: { code: "A1", projectId: "project-1", project: { code: "P1" } } };
    db.reportFindFirst.mockResolvedValueOnce(context).mockResolvedValueOnce(null).mockResolvedValueOnce({ id: "report-2" });

    await expect(UploadRepository.findReportFolderContext("report-1")).resolves.toBe(context);
    expect(db.reportFindFirst).toHaveBeenNthCalledWith(1, {
      where: { id: "report-1", status: "SUBMITTED" },
      select: { id: true, reportDate: true, area: { select: { code: true, projectId: true, project: { select: { code: true } } } } },
    });
    await expect(UploadRepository.reportExists("missing")).resolves.toBe(false);
    await expect(UploadRepository.reportExists("report-2")).resolves.toBe(true);
    expect(db.reportFindFirst).toHaveBeenNthCalledWith(2, { where: { id: "missing", status: "SUBMITTED" }, select: { id: true } });
  });

  it("loads project file context and evaluates whether the project accepts files", async () => {
    db.projectFindFirst
      .mockResolvedValueOnce({ id: "project-1", code: "P1" })
      .mockResolvedValueOnce(null)
      .mockResolvedValueOnce({ id: "project-2", status: ProjectStatus.BERJALAN })
      .mockResolvedValueOnce({ id: "project-3", status: ProjectStatus.SELESAI });

    await expect(UploadRepository.findProjectFileContext("project-1")).resolves.toEqual({ id: "project-1", code: "P1" });
    expect(db.projectFindFirst).toHaveBeenNthCalledWith(1, { where: { id: "project-1", deletedAt: null }, select: { id: true, code: true } });
    await expect(UploadRepository.projectAcceptsFiles("missing")).resolves.toBe(false);
    await expect(UploadRepository.projectAcceptsFiles("active")).resolves.toBe(true);
    await expect(UploadRepository.projectAcceptsFiles("completed")).rejects.toMatchObject({ code: "PROJECT_ALREADY_COMPLETED" });
    expect(db.projectFindFirst).toHaveBeenNthCalledWith(2, { where: { id: "missing", deletedAt: null }, select: { id: true, status: true } });
  });

  it("looks up payees and reduces lookup results to an existence check", async () => {
    const payee = { id: "payee-1", type: "VENDOR", name: "Vendor" };
    db.payeeFindUnique.mockResolvedValueOnce(payee).mockResolvedValueOnce(null).mockResolvedValueOnce(payee);

    await expect(UploadRepository.findPayeeForUpload("payee-1")).resolves.toBe(payee);
    await expect(UploadRepository.payeeExists("missing")).resolves.toBe(false);
    await expect(UploadRepository.payeeExists("payee-1")).resolves.toBe(true);
    expect(db.payeeFindUnique).toHaveBeenCalledWith({ where: { id: "payee-1" }, select: { id: true, type: true, name: true } });
  });

  it("loads assigned areas and counts pending or attached report session photos", async () => {
    const area = { id: "area-1", code: "A1", projectId: "project-1", project: { id: "project-1", code: "P1" }, assignments: [], siteManagerAssignments: [] };
    db.areaFindFirst.mockResolvedValue(area);
    db.photoCount.mockResolvedValue(3);

    await expect(UploadRepository.findAreaWithAssignments("area-1")).resolves.toBe(area);
    expect(db.areaFindFirst).toHaveBeenCalledWith({
      where: { id: "area-1", deletedAt: null, project: { deletedAt: null } },
      select: {
        id: true,
        code: true,
        projectId: true,
        project: { select: { id: true, code: true } },
        assignments: { select: { supervisorId: true, startDate: true, endDate: true } },
        siteManagerAssignments: { select: { siteManagerId: true, startDate: true, endDate: true } },
      },
    });
    await expect(UploadRepository.countReportSessionPhotos("session-1")).resolves.toBe(3);
    expect(db.photoCount).toHaveBeenCalledWith({
      where: { sessionId: "session-1", status: { in: [UploadSessionPhotoStatus.PENDING, UploadSessionPhotoStatus.ATTACHED] } },
    });
  });
});
