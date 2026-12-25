# 0016: Alignment, indent and line spacing

**Date:** 2026-12-25

## Decision

- Document format version 6 gives paragraphs and headings three attributes: `align`, `indent` and `line_spacing`. Older documents are valid as they are.
- **Null means "as the style says"**, and Yjs stores nothing for it. So old and plain paragraphs don't grow, and typing in one writes no format that could overwrite someone else's.
- **Attributes, not blocks around the text.** Changing an attribute is safe while someone else types in the block. Two people who change different formats both keep theirs. For the same format, one of the two stays.
- **Indent** is a number of points: 8 steps of 36, as in Word. On screens under 768 px a step is at most 6% of the width, so that eight steps leave half of it for text.
- **Line spacing** is 1, 1.15, 1.5 or 2 times the height of a line of Plex, which is 1.3 times its text size. Normal text has 1.15. Headings have their own until one is chosen.

## What keeps the format

- A block that becomes a heading, a paragraph and so on keeps all three. A block that becomes an item of a list loses its indent, because the list has one.
- Enter goes on with the same format, also after a heading.
- Backspace at the start takes one step of the indent away before it joins the block above.

## In lists

"Increase indent" and "Decrease indent" move items a level, as Tab and Shift+Tab do. That is how phones do it. When the selection holds lists and other blocks, only the other blocks move.

## Keys

`Ctrl+L`, `E`, `R` and `J` work as in Word, and with Shift as in Google Docs. The browser uses some of them itself, such as `Ctrl+R` to load the page again. While the cursor is in the text of a document that can be edited, the editor always takes them. The toolbar names only the keys with Shift.

## "More tools"

- What doesn't fit in the toolbar is in a panel behind the last button, from the right, with the same buttons and lists. It stays open while they are used.
- All items also stay in the bar, hidden, so their width is known when the window gets wider.
- Under 768 px the bar scrolls in one row instead, as the design of `PhoneEditor` says.
- The design shows one button for alignment and spacing. They are two lists here, because the product plan gives line spacing its own (PAR-03).

## Consequences

- Alignment is read from any pasted HTML. Indent and line spacing from other programs are dropped until paste cleanup.
- The sign of a list item stays at the left when its text is centered.
- Fonts other than Plex have lines of a slightly different height than in Word for the same spacing.
