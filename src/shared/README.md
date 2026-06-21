# `src/shared` — the API contract (single source of truth)

These Zod schemas define request/response shapes. They are validated at the
NestJS controller boundary (via `ZodValidationPipe`) and the inferred types
(`z.infer<...>`) are the same types the controllers return.

**Frontend reuse / monorepo extraction path:** when `Doro-FE` and `Doro-BE` are
unified into a pnpm workspace, move this folder to `packages/shared` and have the
FE import it. The FE's existing `src/features/**/types` then become re-exports of
these schemas — eliminating type drift between client and server.

Until then, keep these schemas mirror-compatible with the FE types in
`Doro-FE/src/features/**/types`.
