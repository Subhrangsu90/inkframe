# 0005. Server folder layout and code style

- **Date:** 2026-12-24
- **Status:** Accepted

## Context

The plan sketched the server as `config/`, `platform/` and `modules/`. The developer already has a layout and style they work in, from an earlier Express project (`backend-cohort`). With one developer, familiar code matters more than the original sketch.

## Decision

- Shared code lives in `src/common/` (`config`, `dto`, `middleware`, `utils`). Each feature lives in `src/modules/<name>/`, with files named `<name>.routes.ts`, `.controller.ts`, `.service.ts`, `.repository.ts` and `.tables.ts`, and a `dto/` folder with one file per request.
- A route is one line: `router.post('/', authenticate, validate(CreateDocumentDto), controller.create)`.
- Controllers only call the service and answer through `ApiResponse`. Services hold the rules and throw `ApiError`. One error handler writes every error.
- Functions are arrow functions, exported together at the end of the file. Classes and routers are default exports.

The plan's technical choices stay: TypeScript, Drizzle, Better Auth, and Zod schemas shared through `packages/contracts`. Responses keep the plan's format (section 4.14): the data itself, or `{ code, message, details? }` for an error, with no `success` wrapper.

## Consequences

- Only an `ApiError` message reaches the client. Any other error is logged and answered with a plain 500.
- Database queries stay in the repository, so services can be read without SQL and every query is easy to find when reviewing access.
