# 0013: Headings, quotes and dividers

**Date:** 2026-12-25

## Decision

- Document format version 3 adds `heading` (levels 1 to 6), `blockquote`, `divider` and `hard_break`. Older documents are valid as they are.
- A quote holds blocks, not text, so it can have several paragraphs, headings and later lists.
- An attribute with a value the editor doesn't know, such as a seventh level of heading, counts as unknown content (decision 0011).
- An extension can put a list of choices in the toolbar, not only buttons. The style list is the first. Named styles (PAR-04) will use the same list.
- `---` at the start of a paragraph makes a divider. Backspace right after takes it back, as with every Markdown form.

## Known limit: two people and one block

Yjs can't rename a block. When a paragraph becomes a heading, or moves into or out of a quote, y-prosemirror deletes the old block and inserts a copy. Two things follow, only when both edits happen before either has reached the other person, usually a fraction of a second, or longer while someone is offline:

- One person changes the style while another types in the same paragraph: what was typed in that moment is lost.
- Both change the style of the same paragraph: the paragraph appears twice.

Changing the level of a heading is safe, because the block stays the same. Every editor on y-prosemirror has this limit. `collaboration.spec.ts` records it, so a change in y-prosemirror will be noticed.

It has to be looked at again before sharing (Phase 3) and before COL-04 keeps offline edits, because both make it more likely. One way out is a single kind of text block in the Yjs document, with its style as an attribute.

## Consequences

- When two people together delete everything in a quote, the empty quote is not valid. The first editor that sees it removes it. Until then the server keeps the edits and waits with the merge.
- Yjs keeps formats for text only, so a hard break has none.
