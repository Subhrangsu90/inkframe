# 0020: Find and replace

**Date:** 2026-12-25

## Decision

- `search` is one of the default extensions. `<nib-find-bar>` is where people type. The document format doesn't change.
- **The match people are at is the selection.** So it stays in its place while someone else types, and closing the bar leaves the cursor there.
- **Matches are painted by the browser** with the CSS Custom Highlight API, as the colors of code are ([decision 0017](0017-code-and-callouts.md)). Nothing is added to the document or the page. Only what is near the screen is painted: with 2,800 matches painted at once, each key took 27 ms.
- **The search is our own**, not `prosemirror-search`. That package reads `$1` in the new text as a pattern, also in a plain search, so replacing a price with "$100" would lose text. It also goes through the whole document for each key and each move of the cursor.
- A replacement is always a step of its own to undo (`asOwnUndoStep`). Without it, Yjs joins everything within half a second.
- The new text gets the format of the first letter it replaces.

## The bar

- The design system has no find bar. It follows the toolbar: a row on `nib-panel`, under the toolbar and above the page, so it never covers what it finds. On phones it has two rows, and two more to replace.
- Replacing is a part of the bar that opens, and is not there for people who can only read.
- "Match case" is a switch, because it takes effect at once.
- The page around the editor passes its keys to the bar with `press(event)`, so Ctrl+F works wherever the focus is. The library itself listens to nothing outside the editor.

## What it finds

- Text in every block, across formats, but not across two blocks or a line break. A space also finds one that keeps words together.
- It ignores the case, unless asked, but not accents.

## Known limits

- Browsers without the Highlight API (Firefox before 140) show no marks. The bar still counts and goes to each match.
- With thousands of matches, such as each "e" in 5,000 words, a key takes about 18 ms while the bar is open. The limit is 16 ms.
- When someone types directly behind a match at the moment another person replaces it, their text can land before the new text. Nothing is lost. Typing over a word does the same.
