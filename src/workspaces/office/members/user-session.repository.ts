import { activeAssignmentDates } from "../../../shared/projects/active-assignment.helper.js";
import { BUSINESS_TIMEZONE } from "../../../core/time/business-date.js";
import { Prisma, ProjectStatus } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import type { UserListItem } from "./user.type.js";

export const userSelect = () =>
  Prisma.validator<Prisma.UserSelect>()({
    id: true,
    name: true,
    username: true,
    phone: true,
    role: true,
    jobTitle: true,
    isActive: true,
    createdAt: true,
    updatedAt: true,
    _count: {
      select: {
        supervisorAssigns: {
          where: {
            ...activeAssignmentDates(),
            area: {
              deletedAt: null,
              project: {
                deletedAt: null,
                archivedAt: null,
                status: { not: ProjectStatus.SELESAI },
              },
            },
          },
        },
      },
    },
  });

export type RawUserRow = Prisma.UserGetPayload<{ select: ReturnType<typeof userSelect> }>;

/** Menghitung jumlah proyek aktif unik (DISTINCT project_id) yang ditangani Site Manager. */
export async function queryManagedProjectCounts(
  client: Prisma.TransactionClient | typeof prisma,
  userIds: string[],
): Promise<Map<string, number>> {
  if (userIds.length === 0) return new Map();
  const rows = await client.$queryRaw<{ siteManagerId: string; count: number }[]>(Prisma.sql`
    SELECT sma.site_manager_id AS "siteManagerId", COUNT(DISTINCT a.project_id)::int AS count
    FROM site_manager_assignments sma
    JOIN areas a ON a.id = sma.area_id
    JOIN projects p ON p.id = a.project_id
    WHERE sma.site_manager_id IN (${Prisma.join(userIds.map((id) => Prisma.sql`${id}`))})
      AND a.deleted_at IS NULL
      AND p.deleted_at IS NULL
      AND p.archived_at IS NULL
      AND p.status <> 'SELESAI'
      AND sma.start_date <= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date
      AND (sma.end_date IS NULL OR sma.end_date >= (CURRENT_TIMESTAMP AT TIME ZONE ${BUSINESS_TIMEZONE})::date)
    GROUP BY sma.site_manager_id
  `);
  return new Map(rows.map((item) => [item.siteManagerId, item.count]));
}

export function mapUserRow(row: RawUserRow, managedProjectCount = 0): UserListItem {
  const { _count, ...rest } = row;
  return {
    ...rest,
    activeAreaCount: _count.supervisorAssigns,
    managedProjectCount,
  };
}

export class UserSessionRepository {
  static async update(
    id: string,
    data: Prisma.UserUpdateInput,
    revokeSessions = false,
  ): Promise<UserListItem> {
    return prisma.$transaction(async (tx) => {
      const updated = await tx.user.update({ where: { id }, data, select: userSelect() });
      if (revokeSessions) {
        await tx.refreshToken.updateMany({
          where: { userId: id, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }
      const managedCounts = await queryManagedProjectCounts(tx, [id]);
      return mapUserRow(updated, managedCounts.get(id) ?? 0);
    });
  }

  static async resetPasswordAndRevokeTokens(
    userId: string,
    passwordHash: string,
  ): Promise<UserListItem> {
    return prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { passwordHash },
        select: userSelect(),
      });

      await tx.refreshToken.updateMany({
        where: { userId, revokedAt: null },
        data: { revokedAt: new Date() },
      });

      const managedCounts = await queryManagedProjectCounts(tx, [userId]);
      return mapUserRow(updatedUser, managedCounts.get(userId) ?? 0);
    });
  }

  static async setStatusAndRevokeTokens(
    userId: string,
    isActive: boolean,
  ): Promise<UserListItem> {
    return prisma.$transaction(async (tx) => {
      const updatedUser = await tx.user.update({
        where: { id: userId },
        data: { isActive },
        select: userSelect(),
      });

      if (!isActive) {
        await tx.refreshToken.updateMany({
          where: { userId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      }

      const managedCounts = await queryManagedProjectCounts(tx, [userId]);
      return mapUserRow(updatedUser, managedCounts.get(userId) ?? 0);
    });
  }
}
