# Frontend design check

For every change that people can see: a screen, a component, a style, an icon or a text. Do it each time, without being asked. The rules themselves are in the [design system](design-system/README.md). If anything here differs from it, the design system wins.

## Before writing code

1. Read the README and look at the preview of each component you need, in `design-system/components/<Name>/`. For a whole screen, start with `EditorLayout`, `LibraryPage`, `SignIn`, `PhoneEditor`, `PhoneLibrary` or `PageSetup`.
2. Read the feature's row in `product-plan.md`, and section 7.3 for the states every screen covers.
3. Reuse before making something new:
   - `apps/web/src/app/shared/ui`: `appButton`, `app-field`, `app-form-error`, `app-banner`, `app-icon` and the toasts
   - `apps/web/src/styles.css`: `link`, `icon-button`, `menu`, `menu-item`, `nav-item` and `skeleton`
   - `packages/editor/toolbar`: toolbar buttons, lists of choices and the floating menu
4. If the design doesn't cover it, choose the closest existing pattern and say so in the summary. Don't invent a new color, size or style.

## While writing it

- Only tokens: Tailwind classes such as `bg-page` in the app, `var(--nib-…)` in the editor library. No raw colors.
- One main button on a screen. Mulberry only for that, for checked controls and for what is active.
- Never color alone: add an icon, a word or a line.
- No control that does nothing yet. Leave it out until its feature exists.
- Text on screen follows "Words" in the design system: sentence case, says what happened and what to do next.
- Toolbar buttons and menus keep the selection, and the focus stays in the document. With the keyboard, the focus stays on the control.

## Before saying it is done

Open the page in a real browser, with the Chrome DevTools tools or a Playwright screenshot, and look at it. Check:

- [ ] Light and dark theme
- [ ] Desktop (1280 px) and phone (320 px): nothing cut off, no sideways scrolling of the page
- [ ] Touch controls are at least 44 px
- [ ] Keyboard only: every control can be reached and used, the focus ring is visible, Esc closes what opened
- [ ] Screen readers: controls have a name, and toggles and lists show their state
- [ ] The states that apply: loading, empty, error, no connection, view only, no access
- [ ] Long names and long text
- [ ] No errors in the browser console
- [ ] Lighthouse, on each page that changed
- [ ] Speed, when the change adds a library, loads more, or touches the editor, a list or a page's first view

Then write in the summary what was checked, what wasn't, and any difference from the design.

### Lighthouse

Use the `lighthouse_audit` tool of Chrome DevTools, once for `desktop` and once for `mobile`. Save the reports outside the project.

| Score | Must be |
| --- | --- |
| Accessibility | 100 |
| Best practices | 100 |
| SEO | 100 on the home page. Measure it on `pnpm dev`: staging tells search engines to stay away. It doesn't matter on pages that need an account |
| Performance | 90 or more on the home page |

- That tool doesn't measure performance. When the home page changes, run `npx lighthouse` three times on a production build or on staging, never on `pnpm dev`, and take the middle score.
- Pages that need an account: use a test account, and check that the report is about that page and not about the sign-in page.
- Fix what fails, or name it in the summary. A score of 100 doesn't replace the list above: Lighthouse can't judge keyboard use, wording or the look of a page.

### Speed

Measure a production build (`pnpm build`) or staging, never `pnpm dev`. Use `performance_start_trace` of Chrome DevTools, once as a computer and once as a phone: `emulate` with the processor 4 times slower and a slow 4G network. Take the middle of three runs.

| What | Limit |
| --- | --- |
| Loading: the largest thing on the page is visible (LCP) | 2.5 s |
| Moving: how much the page jumps while it loads (CLS) | 0.1, and aim for 0 |
| Reacting: from a tap or a key to the next picture (INP) | 200 ms |
| Typing: work for each key, in 5,000 words, on a computer | 16 ms |
| Size: scripts and styles for the first view of a page, compressed | 150 kB, without the editor |

- **Tap and type for real while the trace runs.** INP is empty without it. Try the control that changed, and type at the start and at the end of a long document.
- **Redrawing:** a key or a tap may redraw what changed, not run layout again and again. Animate only `transform` and `opacity`. Don't read sizes right after changing styles.
- **Caching:** files with a hash in their name are kept for a year, pages are checked each time (`vercel.ts`). A second visit must not download the scripts again. Nothing people write is cached.
- **Build:** look at the sizes `pnpm build` prints and compare them with `main`. Load what only one page needs on that page.

The limits for the whole product are in section 9.2 of `product-plan.md`.
