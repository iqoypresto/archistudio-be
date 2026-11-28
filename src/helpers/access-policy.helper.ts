import { Role } from "@prisma/client";

/** Semua role internal dapat membaca Comms dalam project yang dapat mereka akses. */
export const COMMS_ALLOWED_ROLES: readonly Role[] = [
  Role.OWNER,
  Role.ADMIN,
  Role.SITE_MANAGER,
  Role.SUPERVISOR,
];

export const COMMS_MUTATION_ROLES: readonly Role[] = [Role.OWNER, Role.ADMIN];

/** Role operasional lapangan mobile-first yang dapat di-plot pada AreaAssignment (K-01). */
export const FIELD_ROLES: readonly Role[] = [Role.SITE_MANAGER, Role.SUPERVISOR];

export function isFieldRole(role: Role): boolean {
  return FIELD_ROLES.includes(role);
}

export function isCommsAllowedRole(role: Role): boolean {
  return COMMS_ALLOWED_ROLES.includes(role);
}

export function isCommsMutationAllowedRole(role: Role): boolean {
  return COMMS_MUTATION_ROLES.includes(role);
}
