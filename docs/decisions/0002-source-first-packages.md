# 0002. Workspace packages export their TypeScript source

- **Date:** 2026-12-23
- **Status:** Accepted

## Context

The app, the server and the editor library share `model`, `convert`, `docx` and `contracts`. Building each package before every change would slow development and add watch processes. Angular 22 already links workspace libraries by source: a new library's `package.json` exports `./src/public-api.ts`.

## Decision

Each workspace package's `exports` points at `src/index.ts`. Consumers compile it as part of their own build:

- The Angular app and library compile it with `@angular/build`.
- The server runs it with `tsx` in development and bundles it with `tsdown` for production. npm dependencies stay external.
- Vitest compiles it in tests.

Every tsconfig uses `"moduleResolution": "bundler"`, so imports inside packages need no file extensions.

## Consequences

- No package build step during development, and no stale `dist` folders.
- Node.js can't run the server's source directly; it needs `tsx` or the bundle.
- The Angular dev server runs with `prebundle: false` (`angular.json`). Pre-bundling treats these packages as compiled npm packages and fails on their source. Excluding only them isn't enough: pnpm keeps their own dependencies, such as ProseMirror, out of reach of the repository root.
- Before publishing `@inkframe-ui/editor`, `model` and `convert` (Phase 7), each needs a build that writes JavaScript and type declarations, with `publishConfig.exports` pointing at them.
