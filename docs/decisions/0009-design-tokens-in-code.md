# 0009: Design tokens in code

**Date:** 2026-12-25

## Decision

- The tokens, fonts and text styles are plain CSS in `packages/editor/styles`, so the editor library works without Tailwind. The app maps them to Tailwind in `apps/web/src/theme.css`.
- The design system still decides the values. `tokens.spec.ts` fails when the code differs from `docs/design-system/tokens.css`, and checks the contrast rules in both themes.
- Each color is one `light-dark(light, dark)` value. The computer's setting picks the theme, without a script and without a flash of the wrong one. `data-theme` on `<html>`, or on part of a page, overrides it.
- Tailwind's own colors, corners and shadows are removed, so a class can only use a token.
- The 20 text colors from the plan (7.1) are `--nib-ink-<hue>` and `--nib-ink-<hue>-deep`.

## Consequences

- `light-dark()` needs Chrome 123, Firefox 120 or Safari 17.5, all from 2024 or earlier.
- The theme setting and its cookie come with the settings screen. It only has to set `data-theme`.
- Angular Material is mapped when the first screen uses it, so its code isn't loaded before.
