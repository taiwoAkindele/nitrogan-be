import { Module } from "@nestjs/common";
import { APP_INTERCEPTOR } from "@nestjs/core";
import { ConfigModule } from "@nestjs/config";
import { LoggerModule } from "nestjs-pino";
import { validateEnv } from "./config/configuration";
import { PrismaModule } from "./prisma/prisma.module";
import { HealthModule } from "./health/health.module";
import { AuthModule } from "./auth/auth.module";
import { OrgsModule } from "./orgs/orgs.module";
import { MailModule } from "./mail/mail.module";
import { DiscoveryModule } from "./discovery/discovery.module";
import { RolesGuard } from "./common/guards/roles.guard";
import { ResponseInterceptor } from "./common/interceptors/response.interceptor";

@Module({
  imports: [
    ConfigModule.forRoot({
      isGlobal: true,
      validate: validateEnv,
    }),
    LoggerModule.forRoot({
      pinoHttp: {
        transport:
          process.env.NODE_ENV !== "production"
            ? { target: "pino-pretty", options: { singleLine: true } }
            : undefined,
        redact: ["req.headers.authorization", "req.headers.cookie"],
      },
    }),
    PrismaModule,
    MailModule,
    HealthModule,
    AuthModule,
    OrgsModule,
    DiscoveryModule,
  ],
  providers: [
    // RolesGuard is referenced per-controller via @UseGuards; registered here
    // so its Reflector dependency resolves. (Not global — most routes are public
    // or only need auth, not a role.)
    RolesGuard,
    // Example of how to make a guard global later:
    // { provide: APP_GUARD, useClass: JwtAuthGuard },

    // Global success envelope for every 2xx response. The matching error
    // envelope lives in AllExceptionsFilter (registered in main.ts).
    { provide: APP_INTERCEPTOR, useClass: ResponseInterceptor },
  ],
})
export class AppModule {}
