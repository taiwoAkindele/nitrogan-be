import {
  Body,
  Controller,
  Get,
  Post,
  Req,
  UnauthorizedException,
  UseGuards,
} from "@nestjs/common";
import { AuthService } from "./auth.service";
import { JwtAuthGuard } from "../common/guards/jwt-auth.guard";
import { CurrentUser } from "../common/decorators/current-user.decorator";
import { ResponseMessage } from "../common/decorators/response-message.decorator";
import { ZodValidationPipe } from "../common/pipes/zod-validation.pipe";
import { AuthUser, AuthenticatedRequest } from "../common/types/request";
import {
  AcceptInviteDto,
  AcceptInviteSchema,
  LoginDto,
  LoginSchema,
  RegisterDto,
  RegisterSchema,
} from "../shared/auth.schema";

@Controller({ path: "auth", version: "1" })
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Post("register")
  @ResponseMessage("Account created")
  register(@Body(new ZodValidationPipe(RegisterSchema)) dto: RegisterDto) {
    return this.auth.register(dto);
  }

  @Post("login")
  @ResponseMessage("Login successful")
  login(@Body(new ZodValidationPipe(LoginSchema)) dto: LoginDto) {
    return this.auth.login(dto);
  }

  @Post("refresh")
  @ResponseMessage("Session refreshed")
  refresh(@Req() req: AuthenticatedRequest) {
    // Accept refresh token from cookie or Authorization header.
    const fromCookie = (req.cookies as Record<string, string> | undefined)?.[
      "refresh_token"
    ];
    const fromHeader = req.headers.authorization?.replace(/^Bearer\s+/i, "");
    const token = fromCookie ?? fromHeader;
    if (!token) throw new UnauthorizedException("Missing refresh token");
    return this.auth.refresh(token);
  }

  @Post("invite/accept")
  @ResponseMessage("Invitation accepted")
  acceptInvite(
    @Body(new ZodValidationPipe(AcceptInviteSchema)) dto: AcceptInviteDto,
  ) {
    return this.auth.acceptInvite(dto);
  }

  @UseGuards(JwtAuthGuard)
  @Get("me")
  @ResponseMessage("Current user loaded")
  me(@CurrentUser() user: AuthUser) {
    return user;
  }
}
