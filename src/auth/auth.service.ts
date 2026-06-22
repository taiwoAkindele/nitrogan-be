import {
  BadRequestException,
  ConflictException,
  Injectable,
  UnauthorizedException,
} from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { MembershipStatus, Role } from "@prisma/client";
import * as argon2 from "argon2";
import { createHash, randomBytes } from "crypto";
import { PrismaService } from "../prisma/prisma.service";
import { MailerService } from "../mail/mail.service";
import { JwtPayload } from "../common/types/request";
import {
  AcceptInviteDto,
  AuthTokens,
  AuthUserView,
  ChangePasswordDto,
  ForgotPasswordDto,
  LoginDto,
  RegisterDto,
  ResetPasswordDto,
  SessionView,
} from "../shared/auth.schema";

// Password reset tokens are short-lived; the raw token is emailed, only its
// hash is stored.
const RESET_TOKEN_TTL_MS = 60 * 60 * 1000; // 1 hour

@Injectable()
export class AuthService {
  constructor(
    private readonly prisma: PrismaService,
    private readonly jwt: JwtService,
    private readonly config: ConfigService,
    private readonly mailer: MailerService,
  ) {}

  // Registration creates the account (and optional workspace) but does NOT
  // issue tokens — the user signs in afterwards with their new credentials.
  async register(dto: RegisterDto): Promise<AuthUserView> {
    const existing = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (existing) throw new ConflictException("Email already registered");

    const passwordHash = await argon2.hash(dto.password);

    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.create({
        data: { email: dto.email, name: dto.name, passwordHash },
      });
      if (dto.organizationName) {
        const org = await tx.organization.create({
          data: {
            name: dto.organizationName,
            slug: await this.uniqueSlug(dto.organizationName),
          },
        });
        await tx.membership.create({
          data: { userId: u.id, organizationId: org.id, role: Role.Admin },
        });
      }
      return u;
    });

    return { id: user.id, email: user.email, name: user.name };
  }

  async login(dto: LoginDto): Promise<SessionView> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });
    if (!user) throw new UnauthorizedException("Invalid credentials");

    const ok = await argon2.verify(user.passwordHash, dto.password);
    if (!ok) throw new UnauthorizedException("Invalid credentials");

    return this.buildSession(user.id);
  }

  async refresh(refreshToken: string): Promise<AuthTokens> {
    try {
      const payload = await this.jwt.verifyAsync<JwtPayload>(refreshToken, {
        secret: this.config.getOrThrow<string>("JWT_REFRESH_SECRET"),
      });
      return this.signTokens({ sub: payload.sub, email: payload.email });
    } catch {
      throw new UnauthorizedException("Invalid refresh token");
    }
  }

  async acceptInvite(dto: AcceptInviteDto): Promise<SessionView> {
    const invite = await this.prisma.invitation.findUnique({
      where: { token: dto.token },
    });
    if (!invite || invite.acceptedAt || invite.expiresAt < new Date()) {
      throw new UnauthorizedException("Invite is invalid or expired");
    }

    const passwordHash = await argon2.hash(dto.password);
    const user = await this.prisma.$transaction(async (tx) => {
      const u = await tx.user.upsert({
        where: { email: invite.email },
        update: {},
        create: { email: invite.email, name: dto.name, passwordHash },
      });
      await tx.membership.upsert({
        where: {
          userId_organizationId: {
            userId: u.id,
            organizationId: invite.organizationId,
          },
        },
        update: { status: MembershipStatus.active, role: invite.role },
        create: {
          userId: u.id,
          organizationId: invite.organizationId,
          role: invite.role,
          status: MembershipStatus.active,
        },
      });
      await tx.invitation.update({
        where: { id: invite.id },
        data: { acceptedAt: new Date() },
      });
      return u;
    });

    return this.buildSession(user.id);
  }

  async forgotPassword(dto: ForgotPasswordDto): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUnique({
      where: { email: dto.email },
    });

    // Always behave identically whether or not the email exists
    // (enumeration-safe) — only actually send when there is a user.
    if (user) {
      const rawToken = randomBytes(32).toString("hex");
      const tokenHash = this.hashToken(rawToken);
      await this.prisma.passwordResetToken.create({
        data: {
          userId: user.id,
          tokenHash,
          expiresAt: new Date(Date.now() + RESET_TOKEN_TTL_MS),
        },
      });

      const webUrl = this.config.getOrThrow<string>("APP_WEB_URL");
      const resetUrl = `${webUrl}/reset-password?token=${rawToken}`;
      await this.mailer.sendPasswordReset(user.email, resetUrl);
    }

    return { ok: true };
  }

  async resetPassword(dto: ResetPasswordDto): Promise<{ ok: true }> {
    const tokenHash = this.hashToken(dto.token);
    const record = await this.prisma.passwordResetToken.findUnique({
      where: { tokenHash },
    });

    if (!record || record.usedAt || record.expiresAt < new Date()) {
      throw new BadRequestException("Reset link is invalid or has expired");
    }

    const passwordHash = await argon2.hash(dto.password);
    await this.prisma.$transaction([
      this.prisma.user.update({
        where: { id: record.userId },
        data: { passwordHash },
      }),
      this.prisma.passwordResetToken.update({
        where: { id: record.id },
        data: { usedAt: new Date() },
      }),
      // Invalidate any other outstanding reset tokens for this user.
      this.prisma.passwordResetToken.deleteMany({
        where: { userId: record.userId, usedAt: null },
      }),
    ]);

    return { ok: true };
  }

  async changePassword(
    userId: string,
    dto: ChangePasswordDto,
  ): Promise<{ ok: true }> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
    });

    const ok = await argon2.verify(user.passwordHash, dto.currentPassword);
    if (!ok) throw new BadRequestException("Current password is incorrect");

    const passwordHash = await argon2.hash(dto.newPassword);
    await this.prisma.user.update({
      where: { id: userId },
      data: { passwordHash },
    });

    return { ok: true };
  }

  private hashToken(raw: string): string {
    return createHash("sha256").update(raw).digest("hex");
  }

  private async buildSession(userId: string): Promise<SessionView> {
    const user = await this.prisma.user.findUniqueOrThrow({
      where: { id: userId },
      include: {
        memberships: {
          where: { status: MembershipStatus.active },
          include: { organization: true },
        },
      },
    });

    const tokens = this.signTokens({ sub: user.id, email: user.email });
    return {
      user: { id: user.id, email: user.email, name: user.name },
      memberships: user.memberships.map((m) => ({
        organizationId: m.organizationId,
        slug: m.organization.slug,
        name: m.organization.name,
        role: m.role,
      })),
      tokens,
    };
  }

  private signTokens(payload: JwtPayload): AuthTokens {
    const accessToken = this.jwt.sign(payload, {
      secret: this.config.getOrThrow<string>("JWT_ACCESS_SECRET"),
      expiresIn: this.config.getOrThrow<number>("JWT_ACCESS_TTL"),
    });
    const refreshToken = this.jwt.sign(payload, {
      secret: this.config.getOrThrow<string>("JWT_REFRESH_SECRET"),
      expiresIn: this.config.getOrThrow<number>("JWT_REFRESH_TTL"),
    });
    return { accessToken, refreshToken };
  }

  private async uniqueSlug(name: string): Promise<string> {
    const base =
      name
        .toLowerCase()
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-+|-+$/g, "")
        .slice(0, 40) || "workspace";
    let slug = base;
    let n = 1;
    while (await this.prisma.organization.findUnique({ where: { slug } })) {
      slug = `${base}-${n++}`;
    }
    return slug;
  }
}
