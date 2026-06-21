import { Request } from "express";
import { Role } from "@prisma/client";

// The JWT payload we sign and verify.
export interface JwtPayload {
  sub: string; // user id
  email: string;
}

export interface AuthUser {
  id: string;
  email: string;
}

// Set by OrgGuard once membership for the path's org is confirmed.
export interface OrgContext {
  organizationId: string;
  slug: string;
  role: Role;
}

export interface AuthenticatedRequest extends Request {
  user?: AuthUser;
  org?: OrgContext;
}
