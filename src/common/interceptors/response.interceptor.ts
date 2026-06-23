import {
  CallHandler,
  ExecutionContext,
  Injectable,
  NestInterceptor,
} from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { Observable } from "rxjs";
import { map } from "rxjs/operators";
import { ApiSuccess } from "../types/api-response";
import { SKIP_RESPONSE_ENVELOPE } from "../decorators/skip-response-envelope.decorator";
import { RESPONSE_MESSAGE } from "../decorators/response-message.decorator";

const DEFAULT_MESSAGE = "Success";

/**
 * Wraps every 2xx response in the standard success envelope
 * (`{ success, data, message?, meta? }`). Controllers and services keep
 * returning raw payloads — this is the single place the success shape is
 * defined, so changing it is a one-file refactor.
 *
 * The matching error envelope is produced by AllExceptionsFilter; the matching
 * client-side unwrap lives in the frontend axios client.
 */
@Injectable()
export class ResponseInterceptor implements NestInterceptor {
  constructor(private readonly reflector: Reflector) {}

  intercept(
    context: ExecutionContext,
    next: CallHandler,
  ): Observable<unknown> {
    const skip = this.reflector.getAllAndOverride<boolean>(
      SKIP_RESPONSE_ENVELOPE,
      [context.getHandler(), context.getClass()],
    );
    if (skip) return next.handle();

    const message =
      this.reflector.getAllAndOverride<string>(RESPONSE_MESSAGE, [
        context.getHandler(),
        context.getClass(),
      ]) ?? DEFAULT_MESSAGE;

    return next.handle().pipe(
      map((data: unknown): ApiSuccess<unknown> => {
        // Pass through anything a handler has already enveloped.
        if (data && typeof data === "object" && "success" in data) {
          return data as ApiSuccess<unknown>;
        }
        return { success: true, message, data: data ?? null };
      }),
    );
  }
}
