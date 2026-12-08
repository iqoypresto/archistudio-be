import { activeAssignmentDates } from "../../../shared/projects/active-assignment.helper.js";
import { Prisma, ProjectStatus } from "@prisma/client";
import { prisma } from "../../../core/config/prisma.client.js";
import type { UserListItem } from "./user.type.js";

const userSelect = () => Prisma.validator<Prisma.UserSelect>()({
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
      siteManagerAssigns: {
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

type RawUserRow = Prisma.UserGetPayload<{ select: ReturnType<typeof userSelect> }>;

function mapUserRow(row: RawUserRow): UserListItem {
  const { _count, ...rest } = row;
  return {
    ...rest,
    activeAreaCount: _count.supervisorAssigns,
    managedProjectCount: _count.siteManagerAssigns,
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
      return mapUserRow(updated);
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

      return mapUserRow(updatedUser);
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

      return mapUserRow(updatedUser);
    });
  }
}
