import { Injectable } from "@nestjs/common";
import { AuthGuard } from "@nestjs/passport";

// Authenticates the bearer access token via JwtStrategy. Populates req.user.
@Injectable()
export class JwtAuthGuard extends AuthGuard("jwt") {}
