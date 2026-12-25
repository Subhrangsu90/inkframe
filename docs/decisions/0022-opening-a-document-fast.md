# 0022. Opening a document fast

- **Date:** 2026-12-26
- **Status:** Accepted

## Context

On a slow phone (a processor 4 times slower, slow 4G) the text of a 5,000-word document took 4.6 s to appear. The limit is 2.5 s. Most of it was waiting for one thing after the other: the app's code, the editor's code, a file that one needs, the permission to connect, the connection, and only then the text.

## Decision

- **The files are named in the page.** `/doc/*` gets a page of its own, `doc.html`. It is `index.csr.html` with a `modulepreload` for each file of the editor. `apps/web/document-page.mjs` makes it after each build, and stops the build if it can't find the editor.
- **The text doesn't wait for the live connection.** `GET /v1/documents/:id/state` answers with what is stored, as one Yjs update, compressed. `main.ts` asks for it, and for the token of the live connection, before the editor's code has arrived (`core/documents/opening.ts`).
- **The live connection then brings only what is newer.** Yjs merges both, so it doesn't matter which one is first or what they share.
- **Typing can start when the text is shown.** The text waits for the token, because that answer says whether the person may edit. An edit made before the connection is there is an unsaved edit like any other, with the same warnings.
- **The text is drawn before its tools.** The toolbar is filled right after the text is on the screen. The find bar, the menus and the tools of tables and images are loaded then (`@defer`), so they have an entry point of their own, `@nib0-ui/editor/toolbar/menus`.
- **`packages/contracts` uses `zod/mini`,** the small edition of the same library. The browser downloads 12 kB instead of 28 kB. The server still uses the full one for the rest, and its messages.

## Rules for the stored text

- It has the same checks as the live connection: access to the document, and the version of the tab.
- Only a tab of the document's own version gets it. A newer tab waits for the live connection, which upgrades the document first.
- It is never cached, and it is held only in the memory of the tab.
- If it can't be had, nothing is said: the live connection brings the text too, and says what is wrong.

## Results

The largest thing on the page is visible (LCP) on a simulated slow phone, with the server on the same computer:

| | Before | Now | Limit |
| --- | --- | --- | --- |
| 5,000 words | 4.6 s | 3.1 s | 2.5 s |
| Full of tables | 6.2 s | 4.6 s | 2.5 s |

What is left is about 2 s to download 310 kB, and 1 s to start the editor and draw the whole document. To reach 2.5 s, the first drawing has to skip the pages that aren't in view, which belongs to the work on real pages.

## Considered

- **Compressing the live connection:** the text no longer comes that way, and single edits are too small to gain from it. It would cost memory on the server for each connection.
- **Opening the live connection before the editor's code is there:** the text would still need a trip to the server after that code has started, and the open connection would have to be handed over to Hocuspocus.
- **`content-visibility` for blocks that aren't in view:** makes the scroll bar jump, and the editor measures text there.
- **A copy kept in the browser:** decision 0008 allows only unsaved edits.
