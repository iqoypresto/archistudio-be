import {
  BUSINESS_TIMEZONE,
  parseDateOnlyUtc,
  toBusinessDateString,
} from "../../../core/time/business-date.js";
import {
  mapUserRow,
  queryManagedProjectCounts,
  userSelect,
  UserSessionRepository,
} from "./user-session.repository.js";
import { Prisma, type Role } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import type { UserListItem, UserSummaryCount } from "./user.type.js";

export interface FindUsersParams {
  skip: number;
  take: number;
  search?: string;
  role?: Role;
  isActive?: boolean;
  unassignedOnly?: boolean;
  availableFrom?: string;
  sortBy?: "name" | "username" | "createdAt";
  sortOrder?: "asc" | "desc";
}

export class UserRepository extends UserSessionRepository {
  /** Mengambil daftar pengguna beserta total baris untuk paginasi. */
  static async findManyAndCount(params: FindUsersParams): Promise<[UserListItem[], number]> {
    const availableFromDate = params.unassignedOnly
      ? parseDateOnlyUtc(params.availableFrom ?? toBusinessDateString(new Date(), BUSINESS_TIMEZONE))
      : undefined;
    const where: Prisma.UserWhereInput = {
      deletedAt: null,
      ...(params.role && { role: params.role }),
      ...(params.isActive !== undefined && { isActive: params.isActive }),
      ...(availableFromDate && {
        NOT: {
          supervisorAssigns: {
            some: {
              area: {
                deletedAt: null,
                project: { deletedAt: null, status: { not: "SELESAI" } },
              },
              OR: [{ endDate: null }, { endDate: { gte: availableFromDate } }],
            },
          },
        },
      }),
      ...(params.search && {
        OR: [
          { name: { contains: params.search, mode: "insensitive" } },
          { username: { contains: params.search, mode: "insensitive" } },
          { phone: { contains: params.search } },
        ],
      }),
    };
    const orderBy: Prisma.UserOrderByWithRelationInput = {
      [params.sortBy ?? "createdAt"]: params.sortOrder ?? "desc",
    };
    const [rows, total] = await Promise.all([
      prisma.user.findMany({
        where,
        select: userSelect(),
        skip: params.skip,
        take: params.take,
        orderBy,
      }),
      prisma.user.count({ where }),
    ]);
    const userIds = rows.map((row) => row.id);
    const [activeAreaCounts, managedProjectCounts] = userIds.length
      ? await Promise.all([
          prisma.$queryRaw<{ supervisorId: string; count: number }[]>(Prisma.sql`
            SELECT aa.supervisor_id AS "supervisorId", COUNT(DISTINCT aa.area_id)::int AS count
            FROM area_assignments aa
            JOIN areas a ON a.id = aa.area_id
            JOIN projects p ON p.id = a.project_id
            WHERE aa.supervisor_id IN (${Prisma.join(userIds.map((id) => Prisma.sql`${id}`))})
              AND a.deleted_at IS NULL
              AND p.deleted_at IS NULL
              AND p.status <> 'SELESAI'
              AND aa.start_date <= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date
              AND (aa.end_date IS NULL OR aa.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date)
            GROUP BY aa.supervisor_id
          `),
          queryManagedProjectCounts(prisma, userIds),
        ])
      : [[], new Map<string, number>()];
    const countBySupervisor = new Map(activeAreaCounts.map((item) => [item.supervisorId, item.count]));
    return [
      rows.map((row) => ({
        ...mapUserRow(row, managedProjectCounts.get(row.id) ?? 0),
        activeAreaCount: countBySupervisor.get(row.id) ?? 0,
      })),
      total,
    ];
  }

  /** Mengambil ringkasan global jumlah anggota per status aktif dan peran. */
  static async getGlobalSummary(): Promise<UserSummaryCount> {
    const groups = await prisma.user.groupBy({
      by: ["role", "isActive"],
      where: { deletedAt: null },
      _count: { _all: true },
    });
    let total = 0;
    let active = 0;
    let inactive = 0;
    const byRole: Record<Role, number> = {
      OWNER: 0,
      ADMIN: 0,
      SITE_MANAGER: 0,
      SUPERVISOR: 0,
    };
    for (const row of groups) {
      const count = row._count._all;
      total += count;
      byRole[row.role] += count;
      if (row.isActive) active += count;
      else inactive += count;
    }
    return { total, active, inactive, byRole };
  }

  /** Mencari user aktif/nonaktif (belum di-soft delete) berdasarkan ID. */
  static async findById(id: string): Promise<UserListItem | null> {
    const row = await prisma.user.findFirst({
      where: { id, deletedAt: null },
      select: userSelect(),
    });
    if (!row) return null;
    const managedCounts = await queryManagedProjectCounts(prisma, [row.id]);
    return mapUserRow(row, managedCounts.get(row.id) ?? 0);
  }

  /** Memeriksa duplikasi username (case-insensitive) atau nomor HP pada akun lain. */
  static async findConflict(
    username?: string,
    phone?: string,
    excludeUserId?: string,
  ): Promise<{ usernameExists: boolean; phoneExists: boolean }> {
    const normalizedUsername = username?.trim().toLowerCase();
    const conditions: Prisma.UserWhereInput[] = [];
    if (normalizedUsername) {
      conditions.push({ username: { equals: normalizedUsername, mode: "insensitive" } });
    }
    if (phone) conditions.push({ phone });
    if (conditions.length === 0) {
      return { usernameExists: false, phoneExists: false };
    }
    const matches = await prisma.user.findMany({
      where: {
        deletedAt: null,
        ...(excludeUserId && { id: { not: excludeUserId } }),
        OR: conditions,
      },
      select: { username: true, phone: true },
    });
    return {
      usernameExists: Boolean(
        normalizedUsername && matches.some((u) => u.username.toLowerCase() === normalizedUsername),
      ),
      phoneExists: matches.some((u) => u.phone === phone),
    };
  }

  /** Menyimpan akun baru ke dalam database. */
  static async create(data: {
    name: string;
    username: string;
    phone: string;
    passwordHash: string;
    role: Role;
    jobTitle: string;
  }): Promise<UserListItem> {
    const created = await prisma.user.create({
      data: { ...data, isActive: true },
      select: userSelect(),
    });
    return mapUserRow(created, 0);
  }
}
