import {
  CommsDirection,
  PayeeType,
  PaymentStatus,
  Prisma,
  ProjectStatus,
  Role,
  SiteManagerReportType,
  StoragePurpose,
  StorageTargetType,
  StoredFileStatus,
} from "@prisma/client";
import type { Request, Response } from "express";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { prisma } from "../src/core/config/prisma.client.js";
import type { AuthenticatedUser } from "../src/core/security/express.js";
import { parseDateOnlyUtc } from "../src/core/time/business-date.js";
import { FileRepository } from "../src/shared/files/file.repository.js";
import { FileService } from "../src/shared/files/file.service.js";
import { CommsRepository } from "../src/shared/projects/comms.repository.js";
import { ProjectRepository } from "../src/shared/projects/project.repository.js";
import { SiteManagerReportReadService } from "../src/shared/site-manager-reports/site-manager-report-read.service.js";
import { SiteManagerReportRepository } from "../src/shared/site-manager-reports/site-manager-report.repository.js";
import { AgentPaymentTxRepository } from "../src/workspaces/office/agent-payment/agent-payment-tx.repository.js";
import { DashboardRepository } from "../src/workspaces/office/dashboard/dashboard.repository.js";
import { DashboardService } from "../src/workspaces/office/dashboard/dashboard.service.js";
import { PaymentRepository } from "../src/workspaces/office/freelance-payments/payment.repository.js";
import { PaymentService } from "../src/workspaces/office/freelance-payments/payment.service.js";
import { UserRepository } from "../src/workspaces/office/members/user.repository.js";
import { UserService } from "../src/workspaces/office/members/user.service.js";
import { CommsService } from "../src/workspaces/office/projects/comms.service.js";
import { ProjectService } from "../src/workspaces/office/projects/project.service.js";
import { buildOfficeReportsWhere } from "../src/workspaces/office/reports/office-report.helper.js";
import { OfficeSmReportController } from "../src/workspaces/office/site-manager-reports/office-sm-report.controller.js";
import { mockProjectAccessMeta } from "./helpers/project-access-meta.helper.js";

vi.mock("../src/core/config/prisma.client.js", () => ({
  prisma: { $transaction: vi.fn() },
}));

const PROJ_ID = "11111111-1111-4111-8111-111111111111";
const AREA_ID = "22222222-2222-4222-8222-222222222222";
const FILE_ID = "33333333-3333-4333-8333-333333333333";
const NOW = new Date("2026-12-10T09:00:00.000Z");

const ownerActor: AuthenticatedUser = {
  id: "u-owner",
  role: Role.OWNER,
  username: "owner",
  name: "Owner",
  jobTitle: "Owner",
};

const adminActor: AuthenticatedUser = {
  id: "u-admin",
  role: Role.ADMIN,
  username: "admin",
  name: "Admin",
  jobTitle: "Admin",
};

function makeCommsWithProject(creator: AuthenticatedUser) {
  return {
    id: "comms-1",
    projectId: PROJ_ID,
    direction: CommsDirection.INBOUND,
    entryDate: NOW,
    subject: "Berita Acara",
    note: "Catatan awal",
    attachmentStoredFileId: null,
    attachment: null,
    createdById: creator.id,
    updatedById: null,
    createdBy: { id: creator.id, name: creator.name, role: creator.role },
    updatedBy: null,
    createdAt: NOW,
    updatedAt: NOW,
    project: { status: ProjectStatus.BERJALAN, archivedAt: null, deletedAt: null },
  };
}

function makeDrawingFileRecord(): NonNullable<Awaited<ReturnType<typeof FileRepository.findById>>> {
  return {
    id: FILE_ID,
    driveFileId: "drive-drawing-1",
    driveFolderId: "folder-1",
    purpose: StoragePurpose.DRAWING,
    targetType: StorageTargetType.PROJECT,
    targetId: PROJ_ID,
    targetQualifier: null,
    fileName: "denah.png",
    mimeType: "image/png",
    sizeBytes: 1024,
    status: StoredFileStatus.READY,
    uploadedById: ownerActor.id,
    uploadedAt: NOW,
    createdAt: NOW,
    updatedAt: NOW,
    reportPhoto: null,
    paymentRecord: null,
    agentPayment: null,
    drawing: { id: "drawing-1", projectId: PROJ_ID },
    projectDocument: null,
    commsEntry: null,
    siteManagerReportPhoto: null,
    expensePhoto: null,
    expenseProof: null,
  };
}

describe("CR-04 Office Surface Hardening (Critical & High Fixes)", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  describe("CommsService.updateEntry RBAC ownership (BR-35)", () => {
    it("menolak ADMIN mengedit catatan milik OWNER atau user lain dengan 403 FORBIDDEN", async () => {
      vi.spyOn(CommsRepository, "findByIdWithProject").mockResolvedValue(
        makeCommsWithProject(ownerActor),
      );
      const updateSpy = vi.spyOn(CommsRepository, "update");

      await expect(
        CommsService.updateEntry(adminActor, "comms-1", { subject: "Ubah Sepihak" }),
      ).rejects.toMatchObject({
        code: "FORBIDDEN",
        statusCode: 403,
        message: "Hanya pembuat catatan atau Owner yang dapat mengubah catatan komunikasi ini.",
      });
      expect(updateSpy).not.toHaveBeenCalled();
    });

    it("mengizinkan pembuat catatan (ADMIN) dan OWNER untuk mengubah catatan Comms", async () => {
      mockProjectAccessMeta({ id: PROJ_ID });
      const adminOwned = makeCommsWithProject(adminActor);
      vi.spyOn(CommsRepository, "findByIdWithProject").mockResolvedValue(adminOwned);
      vi.spyOn(CommsRepository, "update").mockResolvedValue({
        ...adminOwned,
        subject: "Diperbarui Pembuat",
      });

      const byCreator = await CommsService.updateEntry(adminActor, "comms-1", {
        subject: "Diperbarui Pembuat",
      });
      expect(byCreator.subject).toBe("Diperbarui Pembuat");

      const byOwner = await CommsService.updateEntry(ownerActor, "comms-1", {
        subject: "Diperbarui Owner",
      });
      expect(byOwner.id).toBe("comms-1");
    });
  });

  describe("OfficeSmReportController.list & SiteManagerReportReadService.list", () => {
    it("meneruskan filter projectId, areaId, dan type ke SiteManagerReportReadService.list", async () => {
      const listSpy = vi.spyOn(SiteManagerReportReadService, "list").mockResolvedValue({
        data: [],
        meta: {
          page: 1,
          pageSize: 20,
          totalItems: 0,
          totalPages: 0,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      });
      const json = vi.fn();
      const status = vi.fn().mockReturnValue({ json });
      const req = {
        user: ownerActor,
        query: {
          page: "1",
          pageSize: "20",
          projectId: PROJ_ID,
          areaId: AREA_ID,
          type: "URGENT",
        },
      } as unknown as Request;
      const res = { status } as unknown as Response;

      await OfficeSmReportController.list(req, res);

      expect(listSpy).toHaveBeenCalledWith(ownerActor, 1, 20, {
        projectId: PROJ_ID,
        areaId: AREA_ID,
        type: "URGENT",
      });
      expect(status).toHaveBeenCalledWith(200);
    });

    it("mengembalikan ringkasan ringan untuk Office tanpa payload berat bodyBlocks/photos", async () => {
      vi.spyOn(SiteManagerReportRepository, "findMany").mockResolvedValue([
        [
          {
            id: "sm-rep-1",
            type: SiteManagerReportType.WEEKLY,
            eventDate: null,
            routineWeekStart: new Date("2026-12-07T00:00:00.000Z"),
            routineWeekEnd: new Date("2026-12-13T00:00:00.000Z"),
            bodyBlocks: [{ type: "paragraph", text: "Ringkasan pekerjaan mingguan" }],
            submittedAt: new Date("2026-12-12T10:00:00.000Z"),
            area: {
              id: AREA_ID,
              code: "A1",
              name: "Struktur",
              project: { id: PROJ_ID, code: "VLA01", name: "Villa Ubud" },
            },
            author: { id: "u-sm", name: "Pak Manager" },
            photos: [
              {
                storedFileId: FILE_ID,
                caption: "Foto 1",
                position: 0,
                storedFile: { fileName: "f1.jpg", mimeType: "image/jpeg", sizeBytes: 1000 },
              },
            ],
          },
        ],
        1,
      ]);

      const result = await SiteManagerReportReadService.list(ownerActor, 1, 20, {
        projectId: PROJ_ID,
      });

      const first = result.data[0];
      expect(first).toBeDefined();
      expect(first?.author).toEqual({ id: "u-sm", name: "Pak Manager" });
      expect(first?.preview).toBe("Ringkasan pekerjaan mingguan");
      expect(first?.photoCount).toBe(1);
      expect(first?.routineWeekEnd).toEqual(new Date("2026-12-13T00:00:00.000Z"));
      expect(first?.periodLabel).toMatch(/07 Des.*13 Des 2026/);
      expect(first?.statusLabel).toBe("Tepat Waktu");
      expect(first?.statusTone).toBe("on-time");
      expect(first?.area.project).toEqual({ id: PROJ_ID, code: "VLA01", name: "Villa Ubud" });
      expect(first && "bodyBlocks" in first).toBe(false);
      expect(first && "photos" in first).toBe(false);
    });
  });

  describe("UserService.createUser case-insensitive username", () => {
    it("menormalisasi username ke lowercase sebelum findConflict dan menolak duplikat BudiS vs budis", async () => {
      const conflictSpy = vi.spyOn(UserRepository, "findConflict").mockResolvedValue({
        usernameExists: true,
        phoneExists: false,
      });

      await expect(
        UserService.createUser(ownerActor, {
          name: "Budi Santoso",
          username: "BudiS",
          phone: "081299998888",
          password: "password123",
          role: "SUPERVISOR",
        }),
      ).rejects.toMatchObject({
        code: "CONFLICT",
        statusCode: 409,
        message: "Username sudah terdaftar.",
      });
      expect(conflictSpy).toHaveBeenCalledWith("budis", "081299998888");
    });
  });

  describe("buildOfficeReportsWhere LIKE search escaping", () => {
    it("tidak melakukan double-escape pada karakter _ dan % untuk Prisma contains", () => {
      const where = buildOfficeReportsWhere({
        page: 1,
        pageSize: 20,
        sortBy: "reportDate",
        sortOrder: "desc",
        search: "VLA_01 50%",
      });

      expect(where.OR).toBeDefined();
      const firstClause = where.OR?.[0];
      expect(firstClause?.reportNumber).toEqual({
        contains: "VLA_01 50%",
        mode: "insensitive",
      });
    });
  });

  describe("FileService archived drawing access guard", () => {
    it("menolak ADMIN mengunduh file drawing yang sudah diarsipkan (archivedAt != null)", async () => {
      vi.spyOn(FileRepository, "findById").mockResolvedValue(makeDrawingFileRecord());
      vi.spyOn(FileRepository, "isDrawingArchived").mockResolvedValue(true);

      await expect(FileService.authorizedMetadata(FILE_ID, adminActor)).rejects.toMatchObject({
        code: "FORBIDDEN",
        statusCode: 403,
      });
    });

    it("mengizinkan OWNER mengakses drawing terarsip dan ADMIN mengakses drawing aktif", async () => {
      mockProjectAccessMeta({ id: PROJ_ID });
      vi.spyOn(FileRepository, "findById").mockResolvedValueOnce(makeDrawingFileRecord());
      const archivedSpy = vi.spyOn(FileRepository, "isDrawingArchived").mockResolvedValue(false);
      const ownerMeta = await FileService.authorizedMetadata(FILE_ID, ownerActor);
      expect(ownerMeta.id).toBe(FILE_ID);
      expect(archivedSpy).not.toHaveBeenCalled();

      vi.spyOn(FileRepository, "findById").mockResolvedValueOnce(makeDrawingFileRecord());
      const adminMeta = await FileService.authorizedMetadata(FILE_ID, adminActor);
      expect(adminMeta.id).toBe(FILE_ID);
      expect(archivedSpy).toHaveBeenCalledWith("drawing-1");
    });
  });

  describe("Dashboard, Project BR-34, Payment, & Agent Tx hardening", () => {
    it("DashboardService.getSummary meneruskan parseDateOnlyUtc(targetDate) agar query reports terikat 1 tanggal", async () => {
      vi.spyOn(DashboardRepository, "countActiveProjects").mockResolvedValue(1);
      const areasSpy = vi
        .spyOn(DashboardRepository, "findActiveAreasWithDetails")
        .mockResolvedValue([]);

      await DashboardService.getSummary({ date: "2026-12-10", statusFilter: "ALL" }, NOW);

      expect(areasSpy).toHaveBeenCalledWith(
        undefined,
        "2026-12-10",
        NOW,
        parseDateOnlyUtc("2026-12-10"),
      );
    });

    it("ProjectService.getProjectById menyembunyikan _count.documents dari ADMIN (BR-34)", async () => {
      vi.spyOn(ProjectRepository, "findById").mockResolvedValue({
        id: PROJ_ID,
        code: "VLA01",
        name: "Villa Ubud",
        location: "Ubud",
        clientName: "PT Graha",
        startDate: NOW,
        endDate: null,
        status: ProjectStatus.BERJALAN,
        timezone: "Asia/Makassar",
        routineHolidays: [0],
        createdAt: NOW,
        updatedAt: NOW,
        _count: { areas: 2, drawings: 3, commsEntries: 4, documents: 5 },
        areas: [],
      });

      const adminView = await ProjectService.getProjectById(adminActor, PROJ_ID);
      expect(adminView._count?.documents).toBeUndefined();
      expect(adminView._count?.areas).toBe(2);

      const ownerView = await ProjectService.getProjectById(ownerActor, PROJ_ID);
      expect(ownerView._count?.documents).toBe(5);
    });

    it("PaymentService.updateRecord menolak catatan pembayaran milik payee bertipe AGENT", async () => {
      vi.spyOn(PaymentRepository, "findRecordById").mockResolvedValue({
        id: "rec-1",
        payeeId: "payee-agent",
        status: PaymentStatus.UNPAID,
        amount: new Prisma.Decimal("1000000"),
        recordDate: NOW,
        dueDate: null,
        proofStoredFileId: null,
        proofFile: null,
        createdById: ownerActor.id,
        createdAt: NOW,
        updatedAt: NOW,
        payee: { type: PayeeType.AGENT },
      });

      await expect(
        PaymentService.updateRecord(ownerActor, "rec-1", { status: PaymentStatus.PAID }),
      ).rejects.toMatchObject({ code: "VALIDATION_ERROR", statusCode: 422 });
    });

    it("AgentPaymentTxRepository.createPaymentAtomic menjaga error transaksi asli bila lookup idempotensi gagal", async () => {
      const originalError = new Error("DB serialization conflict");
      vi.spyOn(prisma, "$transaction").mockRejectedValueOnce(originalError);
      vi.spyOn(AgentPaymentTxRepository, "findIdempotentPayment").mockRejectedValueOnce(
        new Error("Idempotency table unavailable"),
      );

      await expect(
        AgentPaymentTxRepository.createPaymentAtomic({
          agentId: "agent-1",
          amount: 500_000n,
          paidAt: NOW,
          note: null,
          proofStoredFileId: FILE_ID,
          actorId: ownerActor.id,
          idempotencyKey: "key-1",
          requestHash: "a".repeat(64),
        }),
      ).rejects.toBe(originalError);
    });
  });
});
