# Inkframe

A document editor for the browser that opens and saves Word files, supports live collaboration and prints what you see. The plan is in [docs/product-plan.md](docs/product-plan.md) and the design system in [docs/design-system](docs/design-system/README.md).

## Requirements

- Node.js 24 (see `.nvmrc`)
- pnpm 11 (`corepack enable` picks the version in `package.json`)
- Docker, for Postgres, Valkey, file storage and the mail catcher

## Commands

| Command              | Does                                                                                                            |
| -------------------- | --------------------------------------------------------------------------------------------------------------- |
| `pnpm install`       | Installs everything                                                                                             |
| `pnpm dev`           | Starts the Docker services, then the app, the server and the worker                                             |
| `pnpm check`         | Format, lint, types and unit tests; the same as CI                                                              |
| `pnpm test:e2e`      | Playwright tests in Chrome, Firefox and WebKit. First run `pnpm --filter @inkframe/e2e exec playwright install` |
| `pnpm build`         | Builds the editor library, the app and the server                                                               |
| `pnpm services:down` | Stops the Docker services                                                                                       |

While `pnpm dev` runs:

| What                  | Where                                                                                                                                                    |
| --------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------- |
| App                   | <http://localhost:4200>                                                                                                                                  |
| Server                | <http://localhost:3000/v1/health>                                                                                                                        |
| Postgres              | `localhost:5440`, user `postgres`, password `postgres`; database `inkframe`. Run `pnpm db:migrate` before the first `pnpm dev` and after a schema change |
| Valkey (job queue)    | `localhost:6390`                                                                                                                                         |
| File storage (S3 API) | <http://localhost:9000>, console at <http://localhost:9001>, key `inkframe` / `inkframe-dev-secret`                                                      |
| Mail catcher          | <http://localhost:8025>                                                                                                                                  |

Ports can be changed with the `INKFRAME_*_PORT` variables in `infra/compose.yaml`. While `pnpm dev` runs, the app passes `/v1` and `/api` on to the server, as it will in production, so the browser only talks to port 4200. Server settings go in `apps/server/.env`; copy `apps/server/.env.example` to `apps/server/.env` before the first `pnpm dev`.

## Layout

```text
apps/
  web/          Angular app
  server/       Node.js server: web.ts (REST, auth, collaboration) and worker.ts (jobs)
  e2e/          Playwright tests
packages/
  model/        @inkframe-ui/model      schema, migrations, validation
  convert/      @inkframe-ui/convert    Markdown, HTML, JSON
  docx/         @inkframe/docx          DOCX reader and writer (private)
  contracts/    @inkframe/contracts     Zod API schemas (private)
  editor/       @inkframe-ui/editor     Angular editor library
tooling/
  eslint/       shared rules, including the import rules
infra/
  compose.yaml  Postgres, Valkey, RustFS and Mailpit for development
docs/           product plan, design system, decisions/
```

Which package may import which is set in the plan (section 4.2) and enforced by `pnpm lint`. Workspace packages export their TypeScript source; see [decision 0002](docs/decisions/0002-source-first-packages.md).

## Working rules

`main` is always deployable. Work in short branches merged by pull request, so CI runs on every change. Record lasting technical decisions as one-page files in `docs/decisions/`.
