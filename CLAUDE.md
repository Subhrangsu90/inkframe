# nib0

A document editor for the browser: Angular 22 app, Node.js and Express server, ProseMirror and Yjs editor library, in one pnpm workspace. The name is always lowercase.

These files are always loaded. Follow them without being asked:

- The check for every change people can see: @docs/frontend-design.md
- Colors, type, spacing, words and layout: @docs/design-system/README.md

Read these when the work touches them:

- `docs/progress.md`: what is done and what comes next. Read it before starting a step, and update it when the step is done.
- `docs/product-plan.md`: what each feature must do. Search it by feature code, such as `BLK-01`.
- `docs/decisions/`: why things are as they are. Record a lasting technical decision as a new one-page file.
- `docs/staging.md`: hosting.
- `README.md`: setup, addresses and ports.

## Code

- **Server** (`apps/server`): follow the layout and style in `docs/decisions/0005-server-layout.md`: one-line routes, thin controllers, rules in services, queries in repositories, `ApiError` for errors, arrow functions exported together at the end.
- **App** (`apps/web`): standalone components and signals. Component names start with `app-`, in the editor library with `nib-`.
- **Editor** (`packages/editor`): a feature is an extension (`docs/decisions/0010-editor-extensions.md`). Commands find types in `state.schema`.
- **Document format:** any change to the schema in `packages/model` needs a new `SCHEMA_VERSION`, a migration and a fixture, also when old documents stay valid.
- **Privacy:** never log what people write, their titles or their email addresses. `console.log` is not allowed in the server.
- Comments, docs and text in the app use short, plain English.

## Checks

Before saying that something is done:

1. `pnpm check` (format, lint, types and unit tests)
2. `pnpm build`
3. `pnpm test:e2e` for anything that people see or that saves text. Not at the same time as `pnpm test`: both use the database `inkframe_test`.

Editor features also need a test with two people editing at once. Say plainly what was not run or did not pass.

## Git

- Start each step on a new branch from `development`, from a clean tree. It goes back into `development` by pull request, which updates staging. `main` is for production and gets `development` when the developer says so: `docs/decisions/0023-branches.md`.
- The developer commits and pushes. Do it only when asked.
- This repository is public. Never put passwords, keys, `.env` values or personal details in a file here.
- Names that still say `inkframe` (databases, Docker, Render, folder) stay: `docs/decisions/0012-renamed-to-nib0.md`.
