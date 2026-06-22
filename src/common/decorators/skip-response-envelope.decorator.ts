import { SetMetadata } from "@nestjs/common";

export const SKIP_RESPONSE_ENVELOPE = "skipResponseEnvelope";

/**
 * Opt a route (or controller) out of the global success envelope — for
 * responses that must keep an exact external shape (e.g. health probes).
 */
export const SkipResponseEnvelope = () =>
  SetMetadata(SKIP_RESPONSE_ENVELOPE, true);
