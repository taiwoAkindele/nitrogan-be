import { SetMetadata } from "@nestjs/common";

export const RESPONSE_MESSAGE = "responseMessage";

/**
 * Sets the human-readable action message carried in the success envelope's
 * `message` field (e.g. "Login successful"). ResponseInterceptor reads it; the
 * frontend toasts it on mutations. Phrase it as a completed action.
 */
export const ResponseMessage = (message: string) =>
  SetMetadata(RESPONSE_MESSAGE, message);
