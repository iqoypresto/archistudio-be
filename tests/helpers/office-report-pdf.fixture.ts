import { ProjectStatus, ReportStatus, ReportType, Role, StoragePurpose, StorageTargetType, StoredFileStatus, WeatherType } from "@prisma/client";
import { AUTH_COOKIES } from "../../src/core/security/cookie.util.js";
import { signAccessToken } from "../../src/core/security/jwt.util.js";
export const REPORT_ID = "44444444-4444-4444-8444-444444444444";
export const AREA_ID = "11111111-1111-4111-8111-111111111111";
export const PROJECT_ID = "22222222-2222-4222-8222-222222222222";
export const now = new Date("2026-12-01T08:00:00.000Z");

export function authHeader(role: Role, sub = "user-1") {
  return {
    Cookie: `${AUTH_COOKIES.access}=${signAccessToken({
      sid: "b".repeat(64),
      sub,
      role,
      username: role.toLowerCase(),
      name: role,
      jobTitle: role,
    })}`,
  };
}

export function makeListRecord(overrides?: Partial<{ archivedAt: Date | null }>) {
  return {
    id: REPORT_ID,
    reportNumber: "LH/CLIENT26/A/20261201",
    reportDate: new Date("2026-12-01T00:00:00.000Z"),
    reportType: ReportType.WORK,
    status: ReportStatus.SUBMITTED,
    isLate: true,
    submittedAt: now,
    archivedAt: overrides?.archivedAt ?? new Date("2026-12-02T00:00:00.000Z"),
    signedByName: "Budi Supervisor",
    signedByTitle: "Supervisor",
    area: {
      id: AREA_ID,
      code: "A",
      name: "Struktur",
      project: {
        id: PROJECT_ID,
        code: "CLIENT26",
        name: "Renovasi Kantor",
        timezone: "Asia/Jakarta",
        status: ProjectStatus.BERJALAN,
        archivedAt: null,
      },
    },
    supervisor: { id: "sup-1", name: "Budi Supervisor", jobTitle: "Supervisor", role: Role.SUPERVISOR },
    _count: { photos: 2 },
  };
}

export function makeDetailRecord() {
  return {
    id: REPORT_ID,
    reportNumber: "LH/CLIENT26/A/20261201",
    areaId: AREA_ID,
    supervisorId: "sup-1",
    reportDate: new Date("2026-12-01T00:00:00.000Z"),
    reportType: ReportType.WORK,
    status: ReportStatus.SUBMITTED,
    progressText: "Pemasangan rangka plafon lantai 2 selesai 80%.",
    obstaclesText: "Tidak ada kendala berarti.",
    tomorrowPlanText: "Lanjut penutupan gypsum.",
    weather: WeatherType.CERAH,
    workerCount: 7,
    noWorkReason: null,
    locationText: "Lantai 2 Sayap Barat",
    submittedAt: now,
    isLate: false,
    signedByName: "Budi Supervisor",
    signedByTitle: "Supervisor",
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    area: {
      id: AREA_ID,
      code: "A",
      name: "Struktur",
      deletedAt: null,
      project: {
        id: PROJECT_ID,
        code: "CLIENT26",
        name: "Renovasi Kantor",
        location: "Jakarta Selatan",
        clientName: "PT Klien",
        timezone: "Asia/Jakarta",
        status: ProjectStatus.BERJALAN,
        archivedAt: null,
        deletedAt: null,
      },
    },
    supervisor: { id: "sup-1", name: "Budi Supervisor", jobTitle: "Supervisor", role: Role.SUPERVISOR },
    photos: [] as Array<{
      id: string;
      reportId: string;
      storedFileId: string;
      caption: string | null;
      sortOrder: number;
      takenAt: Date | null;
      createdAt: Date;
      storedFile: {
        id: string;
        driveFileId: string | null;
        driveFolderId: string;
        purpose: StoragePurpose;
        targetType: StorageTargetType;
        targetId: string;
        targetQualifier: string | null;
        fileName: string;
        mimeType: string;
        sizeBytes: number;
        status: StoredFileStatus;
        uploadedById: string;
        uploadedAt: Date | null;
        createdAt: Date;
        updatedAt: Date;
      };
    }>,
  };
}
