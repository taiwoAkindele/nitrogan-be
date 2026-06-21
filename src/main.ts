import { ConfigService } from "@nestjs/config";
import { NestFactory } from "@nestjs/core";
import cookieParser from "cookie-parser";
import helmet from "helmet";
import { Logger } from "nestjs-pino";
import { AppModule } from "./app.module";
import { AllExceptionsFilter } from "./common/filters/http-exception.filter";

async function bootstrap() {
  const app = await NestFactory.create(AppModule, { bufferLogs: true });
  app.useLogger(app.get(Logger));

  const config = app.get(ConfigService);
  const prefix = config.getOrThrow<string>("API_PREFIX");

  app.setGlobalPrefix(prefix);
  app.enableVersioning();
  app.use(helmet());
  app.use(cookieParser());
  app.enableCors({
    origin: config.getOrThrow<string>("CORS_ORIGIN"),
    credentials: true,
  });
  // Validation is handled per-route by ZodValidationPipe (schemas in src/shared),
  // so we deliberately do NOT register Nest's class-validator-based ValidationPipe.
  app.useGlobalFilters(new AllExceptionsFilter());

  const port = config.getOrThrow<number>("PORT");
  await app.listen(port);

  const logger = app.get(Logger);
  logger.log(`Nitrogan API listening on http://localhost:${port}/${prefix}`);
}

void bootstrap();
