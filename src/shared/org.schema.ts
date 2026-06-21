import { z } from "zod";

// Slug: lowercase, url-safe, used in /org/[slug].
export const slugRegex = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export const CreateOrgSchema = z.object({
  name: z.string().min(1).max(120),
  slug: z
    .string()
    .min(2)
    .max(48)
    .regex(slugRegex, "Use lowercase letters, numbers and hyphens"),
});
export type CreateOrgDto = z.infer<typeof CreateOrgSchema>;

export const InviteMemberSchema = z.object({
  email: z.string().email(),
  role: z.enum(["Admin", "Member"]).default("Member"),
});
export type InviteMemberDto = z.infer<typeof InviteMemberSchema>;

export const UpdateMemberRoleSchema = z.object({
  role: z.enum(["Admin", "Member"]),
});
export type UpdateMemberRoleDto = z.infer<typeof UpdateMemberRoleSchema>;

export interface TeamMemberView {
  id: string; // membership id
  userId: string;
  name: string;
  email: string;
  role: "Admin" | "Member";
  avatarInitial: string;
  status: "active" | "invited" | "deactivated";
}

export interface SeatUsageView {
  used: number;
  total: number;
}
