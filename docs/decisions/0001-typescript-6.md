# 0001. TypeScript 6.0 for the whole workspace

- **Date:** 2026-12-23
- **Status:** Accepted

## Context

TypeScript 7 (the native compiler) is the latest release. Angular 22's compiler, `@angular/build` and `ng-packagr` accept only `typescript >=6.0 <6.1`, and so does `typescript-eslint` 8.

## Decision

Every package in the repository uses TypeScript `~6.0`. One version avoids two compilers disagreeing about the same shared source.

## Consequences

- TypeScript 6 defaults matter: `types` is empty unless a tsconfig lists it, and `strict` is on. `tsconfig.base.json` still sets `strict` explicitly.
- Move to TypeScript 7 when Angular and `typescript-eslint` support it, in one change for the whole workspace.
