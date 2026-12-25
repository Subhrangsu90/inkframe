# 0012: Inkframe is now nib0

**Date:** 2026-12-25

## Decision

- The product is called **nib0**, always in lowercase, also at the start of a sentence. Say "nib zero".
- The tagline is "Start from zero. Write together."
- Packages are `@nib0-ui/*` (meant for publishing) and `@nib0/*` (private). Environment variables for local ports start with `NIB0_`.
- These keep the old name, because people never see them and they belong to running services:
  - the database `inkframe`, `inkframe_test` and the roles `inkframe_owner`, `inkframe_app` and `inkframe_system`
  - the Docker project `inkframe`, which owns the local database volumes
  - the Render services `inkframe-staging` and `inkframe-staging-queue`
  - the development secrets
  - the GitHub repository and the Vercel address, until the domain is connected
- Component names start with `app-` in the app and `nib-` in the editor library, as in `<nib-editor>`. Design tokens and the design system's classes start with `nib-`, as in `--nib-accent`. They were `if-` and `ink-`. Names such as `ink-teal` stay: there, ink is the color of the text.

## Why

- A nib is the tip of a pen, and zero is the blank page. The name is short and `nib0.com` was free.
- Renaming the Docker project would start the local services with empty volumes. Renaming a service in `render.yaml` would make Render create a new one next to the old one.
- Renaming live database roles means new passwords and connection settings everywhere, for a name only developers see.

## Consequences

- No trademark check has been made. Do one before the public launch.
- The `@nib0` and `@nib0-ui` scopes on npm are not reserved. That is needed before the editor is published.
