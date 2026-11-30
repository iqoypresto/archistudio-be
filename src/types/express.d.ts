import type { Role } from "@prisma/client";

export interface AuthenticatedUser {
  id: string;
  role: Role;
  username: string;
  name: string;
  jobTitle: string;
}

export interface AuthenticatedProfile extends AuthenticatedUser {
  phone: string;
}

declare global {
  namespace Express {
    interface Request {
      user?: AuthenticatedUser;
      authProfile?: AuthenticatedProfile;
      authSessionHash?: string;
    }
  }
}

export {};
