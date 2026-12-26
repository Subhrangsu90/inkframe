# Progress

What is built, measured against the [product plan](product-plan.md#6-roadmap). The plan says what each phase contains and why; this file only says what is finished.

**Now:** Phase 1, the editor, works on staging ([staging.md](staging.md)) and its gate is passed. Phase 2 is being built in the order of its [design](design/phase-2.md#11-order-of-work): steps 1 to 3 of 15 are done. Its steps are merged into `development` together when the phase is complete, so staging doesn't have them yet. `main` waits until the Alpha ([decision 0023](decisions/0023-branches.md)).
**Last updated:** 2026-12-26

| Phase | Status |
| --- | --- |
| 0. Foundation | Complete |
| 1. Editor | Gate passed; a few items stay open below |
| 2. Documents | In progress |
| 3. Sharing → Alpha | Not started |
| 4. Pages | Not started |
| 5. Word files → Closed beta | Not started |
| 6. Review → Open beta | Not started |
| 7. Launch → Public launch | Not started |
| 8. Growth | Not started |

## Rules

- Tick an item only when it is built and its tests pass, in the same commit as the work. Features also meet the plan's definition of done (section 9.4).
- If an item is partly done, leave it open and split it or add a note.
- A phase is complete when every gate item is ticked. The next phase starts only then.
- When the plan changes, update this file in the same commit.

## Phase 0: Foundation

Steps follow the plan's "Order for the first weeks" (section 6.1).

**1. Repository, CI and Docker services**

- [x] Workspaces, import rules, and format, lint, type, test and build commands
- [x] Docker services: Postgres, Valkey, RustFS and Mailpit
- [x] Database roles that can't bypass row-level security
- [x] Server and worker start, with checked settings and a health endpoint
- [x] Third-party request check, passing in Chromium
- [x] Third-party request check passing in Firefox and WebKit
- [x] CI passing on GitHub

**2. Document model**

- [x] Schema with paragraph and text
- [x] Migration runner, with a fixture for version 1 and a test that fails if a version has no migration or fixture
- [x] Validation: structure, schema, and depth, node and text limits

**3. Basic editor**

- [x] ProseMirror editor bound to a Yjs document in memory, at `/doc/:id`; browser tests pass in Chromium

**4. Server**

- [x] Email and password: sign-up, verification, sign-in, reset, sign-out (server only; the screens come with step 8)
- [x] Google sign-in: joins an existing account only when its email is verified, and keeps none of Google's tokens. Tested with a stand-in for Google
- [x] Signed in with the real Google, locally and on staging
- [x] `documents` table, first migration and row-level security
- [x] `documents` REST routes: create, list, open, rename, trash, restore
- [x] Access function, with all four roles; only the owner can hold one until sharing (Phase 3)
- [x] One error format for every response
- [x] Logs without content: no titles, emails, tokens or error messages, checked by tests
- [x] Job queue: retries, ids only, one waiting job for an id; the worker keeps running (its first job comes with step 5)

**5. Collaboration and saving**

- [x] Collaboration endpoint on the server: single-use token, access checks, loading, live editing, size limits
- [x] Write queue and the `document_updates` table; live editing stores every edit through it
- [x] The editor page edits the live document, with a development-only page for signing in, since replaced by the screens of step 8
- [x] Save confirmations, sent only after the database write; the app shows "Saved" only after one
- [x] Connection-loss rules: "Offline" and its banner after 5 seconds, typing goes on, a warning before leaving with unsaved edits. The 10-minute reminder, "Download a copy" and the expired-session window are in Phase 2
- [x] Background job that merges updates and refreshes the JSON copy; an invalid document is held back with its edits kept, and the worker looks for missed ones every minute

**6. Version guards**

- [x] Schema version guards: a tab older than the document is refused and asked to reload; a newer one upgrades the document after older tabs have saved and left ([decision 0006](decisions/0006-upgrading-live-documents.md)). The third guard is in Phase 1

**7. Staging**

- [x] Setup for Vercel, Render and Neon, rehearsed locally in production mode
- [x] Staging environment deployed, and every check in [staging.md](staging.md) passes
- [x] Rate limits see each person's real address behind Vercel and Render

**8. Design**

- [x] Design tokens in the app: light and dark, fonts, Tailwind ([decision 0009](decisions/0009-design-tokens-in-code.md))
- [x] Six key screens in both themes: three built, three designed in `docs/design-system` and built with their features
  - [x] Sign-in: create an account, verify, sign in, reset the password (the email link follows in Phase 2)
  - [x] Library: all documents, trash, new, rename, restore, grid and list, phone layout. Typing in a document updates its "Edited" time. Search, sorting, folders, templates and deleting for good follow in Phase 2
  - [x] Editor: the page on the desk, a name that can be changed, save status, messages, and the way back to the library. The toolbar, ruler, outline and status bar come with their features in Phase 1, Share with its dialog
  - [x] Share dialog: designed; built with sharing in Phase 3
  - [x] Page setup: designed; built with pages in Phase 1
  - [x] Phone editor: designed, and the page already fits a phone; the toolbar above the keyboard comes in Phase 1

**Gate**

- [x] Two browsers edit one plain document live
- [x] After one loses its connection for 30 seconds while both keep typing, they converge
- [x] Killing the server right after "Saved" appears loses nothing
- [x] With the database paused, the status shows "Not saved", and the edits are stored when it returns
- [x] With the worker or Valkey stopped, editing and saving still work, and merges catch up
- [x] After 10 minutes offline with edits on both sides, everything merges
- [x] An older client is refused
- [x] A merge that runs while an edit with a lower `seq` commits late loses nothing
- [x] A second user can't read or write the document
- [x] Neither running database role can bypass row-level security
- [x] After closing the tab, the browser holds no document data

## Phase 1: Editor

- [x] Extension system: content, shortcuts, input rules, plugins and node views, also with two people editing ([decision 0010](decisions/0010-editor-extensions.md)). Slash menu items are part of it too
- [x] The third version guard: an editor that meets content it doesn't know stops and leaves it untouched ([decision 0011](decisions/0011-unknown-content.md))
- [x] Toolbar with undo, redo and the five text formats; one row that scrolls when it is too narrow
- [x] "More tools" menu for toolbar items that don't fit, from 768 px. Phones keep one row that scrolls
- [x] Floating menu above selected text, with the text formats; not on touch screens
- [x] Slash menu: headings, lists, quote, divider, code, callout, table and image, searched as you type (EDT-01), and the hint "Type / for commands…" in an empty document (EDT-04)
- [ ] Design tokens mapped to Angular Material, with the first screen that uses it
- [x] Bold, italic, underline, strikethrough and inline code, with shortcuts and Markdown (TXT-01); document format version 2
- [x] Headings 1 to 6, quotes, dividers and line breaks inside a paragraph, with shortcuts, Markdown and a style list in the toolbar (BLK-01); document format version 3 ([decision 0013](decisions/0013-headings-quotes-dividers.md))
- [ ] When one person changes a block's kind (such as paragraph to heading, quote, list or code) or moves a list item, what someone else types in it at that moment is lost. When both change it, it can appear twice. Must be solved before sharing: see the gate of Phase 3 ([decision 0013](decisions/0013-headings-quotes-dividers.md#known-limit-two-people-and-one-block), [decision 0014](decisions/0014-lists.md))
- [x] Typing over the whole document after Ctrl+A keeps the format and the style, as in Word
- [x] Documents open faster: the stored text comes before the live connection, and the menus after the text ([decision 0022](decisions/0022-opening-a-document-fast.md))
- [ ] A document opens within 2.5 s on a slow phone, as [frontend-design.md](frontend-design.md#speed) asks. Now 3.1 s with 5,000 words and 4.6 s when it is full of tables. Next, with real pages: draw first only what is in view. The library is just over the limit, at 2.6 s
- [x] Links, text color, highlight, font, size, small, lowered and raised text, and clear formatting (TXT-02 to TXT-06, TXT-08, TXT-09); document format version 5 ([decision 0015](decisions/0015-text-styles.md))
- [ ] The font of the whole document (TXT-07), with page setup
- [x] Paragraph formatting: alignment, indent and line spacing (PAR-01 to PAR-03); document format version 6 ([decision 0016](decisions/0016-paragraph-format.md))
- [x] Bullet, numbered and task lists: nesting, shortcuts, Markdown, toolbar, and checklists pasted from Google Docs and GitHub (BLK-02); document format version 4 ([decision 0014](decisions/0014-lists.md))
- [x] A selected block that someone else deletes no longer stops the live editor
- [x] Indent buttons in the toolbar, so phones can nest list items too
- [x] Code blocks with 15 languages, line numbers, wrapping and a copy button (BLK-03), and callouts of four kinds (BLK-04); document format version 7 ([decision 0017](decisions/0017-code-and-callouts.md))
- [x] Tables with a header row, rows and columns, widths, cell colors and tools for mouse, keyboard and touch (BLK-05); document format version 8 ([decision 0018](decisions/0018-tables.md))
- [x] Images from this device, the clipboard, a drag or the web, with upload, retry, size, description, caption and a larger view (BLK-06); document format version 9 ([decision 0019](decisions/0019-images.md))
- [x] A bucket for staging ([staging.md](staging.md), step 8); an image added there is still shown after a reload
- [x] Find and replace: match case, all matches marked, replace one or all in one step to undo (EDT-05) ([decision 0020](decisions/0020-find-and-replace.md))
- [x] Paste cleanup for Word, Excel, Google Docs and Sheets, VS Code and web pages (EDT-06), and a status bar with words, characters and reading time (EDT-07) ([decision 0021](decisions/0021-paste-cleanup-and-status-bar.md))

**Gate**

- [x] Every feature passes its tests alone and with two people editing at once. `every-feature.spec.ts` uses each shortcut, button and slash menu item while someone else types in the same place. Text is lost only in the known case above: a block that changes its kind, or a list item that moves
- [x] Typing stays under 16 ms per key on a 5,000-word document: 8 to 9 ms in plain text, 13 to 14 ms among headings, tables, code and lists, and no slower while four others type (measured on the production build, on a laptop)
- [x] Paste tests use real clipboard captures, in `packages/editor/core/extensions/paste/captures`: Word, Excel, Google Docs, Google Sheets and VS Code, copied by hand from sample documents

After the gate:

- [ ] Launch date set from measured speed

## Phase 2: Documents

The tables, routes, screens and the order of work are in the [design](design/phase-2.md).

- [x] Detailed design
- [x] Its [questions](design/phase-2.md#1-questions-for-the-developer) answered
- [x] Documents can be created with content, duplicated and deleted for good, in the library and on the server
- [x] Limits on how much one person can ask of the server
- [ ] On staging: create a document of almost 5 MB. Vercel passes the request on, and may have a lower limit of its own
- [x] Folders in folders, in the sidebar with their documents; documents and folders are moved by menu or by dragging (DOC-09)
- [ ] Library: title search, sorting, selecting several, trash screen, templates
- [x] Document lists kept in the tab's memory: shown at once, then refreshed; cleared on signing out (DOC-01)
- [ ] Accounts, settings, deletion, export
- [ ] Save status, recovery, sessions
- [ ] Offline editing in an open tab
- [ ] Safety net for unsaved edits (COL-04, [decision 0008](decisions/0008-unsaved-edits-in-the-browser.md))
- [ ] Version history
- [ ] Image quotas and cleanup
- [x] An image pasted into another document belongs to both, so deleting one leaves it in the other
- [ ] Copy what is left in `images.document_id` to `document_images` once more, and drop the column. Not in the same release as the step above; at the latest with the image cleanup
- [ ] Photos lose what the camera wrote into them, such as the place, before sharing (Phase 3)
- [ ] Backup, restore, storage errors
- [ ] Markdown, HTML and JSON
- [ ] Installable app and offline page
- [ ] Release Plan and Data Safety Plan written

**Gate**

- [ ] A document made on one computer opens on another with its images and can be restored to an older version
- [ ] Account deletion leaves no rows or files
- [ ] A full quota, a refused save and a lost connection each show the right message and a way to keep the text
- [ ] localStorage and caches never hold user content; IndexedDB holds only unsaved edits, and is empty after "Saved" and after signing out
- [ ] Unsaved edits come back after the browser is killed, and never for another account

## Phase 3: Sharing → Alpha

- [ ] Roles, invitations, link access, share dialog
- [ ] Live cursors, presence and following
- [ ] Public links
- [ ] Search and library views
- [ ] Convergence test suite
- [ ] `nib0.com` connected to the app, Google sign-in and email ([steps](staging.md#later-connect-nib0com)). Invitations need it: without a domain, email reaches only the account owner

**Gate**

- [ ] All clients always converge to a valid document
- [ ] **Before anyone can share:** no typed text is lost, and no block appears twice, when one person changes a block's kind or moves a list item while another types in it. Then `REPLACES_THE_BLOCK` and `MOVES_AN_ITEM` can go from `every-feature.spec.ts` ([decision 0013](decisions/0013-headings-quotes-dividers.md#known-limit-two-people-and-one-block))
- [ ] Every role is tested against every action over REST and collaboration
- [ ] A removed person is disconnected within a few seconds
- [ ] Before alpha users are invited: outside security review of accounts, access rules, database roles, storage, roles, invitations and public links, with serious findings fixed

## Phase 4: Pages

- [ ] Page setup and both layouts
- [ ] Ruler, page color, page break, zoom
- [ ] Pagination and page view
- [ ] Printing, headers, footers, page numbers
- [ ] Outline panel

**Gate**

- [ ] A 12-page test document has the same pages on screen and in print, in Chrome, Firefox and Safari
- [ ] Two people using the same browser on different screens see the same page breaks
- [ ] Across the three browsers, page breaks differ by at most one line per page
- [ ] Page view adds no typing delay

## Phase 5: Word files → Closed beta

- [ ] Test set of at least 100 real documents, with permission to use them
- [ ] Named styles and paragraph spacing
- [ ] Merged cells, footnotes, contents, bookmarks, image wrapping, formatted headers
- [ ] DOCX import, report, original file
- [ ] DOCX export
- [ ] PDF download
- [ ] Limits and fuzz tests for bad files

**Gate**

- [ ] Every file in the test set imports without an error or lost text
- [ ] Exported files open in Word without a repair message
- [ ] Level A content is unchanged after import → export → import, checked automatically
- [ ] At least 90% of the test set is rated "good enough to keep working on" by a person comparing it with Word

## Phase 6: Review → Open beta

- [ ] Suggestion spike
- [ ] Comments and mentions
- [ ] Suggestions
- [ ] Notifications and email
- [ ] Compare versions
- [ ] Comments and tracked changes in DOCX

**Gate**

- [ ] Comments stay on the right text through concurrent edits
- [ ] Accepting or rejecting suggestions is correct in lists and tables
- [ ] Comments and suggestions round-trip through Word

## Phase 7: Launch → Public launch

- [ ] Accessibility audit and fixes, including a screen reader pass
- [ ] Real iOS and Android devices
- [ ] Second live instance, health checks and alerts
- [ ] Security review, restore drill, load test, response compression and caching
- [ ] Landing page, help, supported Word features page, social cards, sitemap
- [ ] Privacy policy, terms, data processing agreements, DPDP Act and GDPR review
- [ ] `@nib0-ui/editor` 1.0 and READMEs

**Gate**

- [ ] No critical or serious accessibility or security issue is open
- [ ] A backup was restored successfully in the last 30 days
- [ ] Every public claim has a passing test or check behind it

## Phase 8: Growth

Independent tracks, ordered by user demand after launch. There is no gate.

- [ ] Plans
- [ ] Block mode
- [ ] AI
- [ ] Teams
- [ ] Technical writing and focus
- [ ] Languages
