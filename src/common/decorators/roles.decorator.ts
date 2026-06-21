import { SetMetadata } from "@nestjs/common";
import { Role } from "@prisma/client";

export const ROLES_KEY = "roles";

// Restrict a handler to specific org roles. Enforced by RolesGuard.
// Usage: `@Roles(Role.Admin)`
export const Roles = (...roles: Role[]) => SetMetadata(ROLES_KEY, roles);
