import { z } from "zod";

export const RegisterSchema = z.object({
  email: z.string().email(),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(120),
  // Optional: name a workspace to create on signup (self-serve onboarding).
  organizationName: z.string().min(1).max(120).optional(),
});
export type RegisterDto = z.infer<typeof RegisterSchema>;

export const LoginSchema = z.object({
  email: z.string().email(),
  password: z.string().min(1),
});
export type LoginDto = z.infer<typeof LoginSchema>;

export const RefreshSchema = z.object({
  refreshToken: z.string().min(1).optional(), // also accepted via cookie
});
export type RefreshDto = z.infer<typeof RefreshSchema>;

export const AcceptInviteSchema = z.object({
  token: z.string().min(1),
  password: z.string().min(8).max(128),
  name: z.string().min(1).max(120),
});
export type AcceptInviteDto = z.infer<typeof AcceptInviteSchema>;

export interface AuthTokens {
  accessToken: string;
  refreshToken: string;
}

export interface AuthUserView {
  id: string;
  email: string;
  name: string;
}

export interface MembershipView {
  organizationId: string;
  slug: string;
  name: string;
  role: "Admin" | "Member";
}

export interface SessionView {
  user: AuthUserView;
  memberships: MembershipView[];
  tokens: AuthTokens;
}
