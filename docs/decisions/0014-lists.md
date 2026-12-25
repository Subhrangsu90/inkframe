# 0014: Lists

**Date:** 2026-12-25

## Decision

- Document format version 4 adds `list` and `list_item`. Older documents are valid as they are.
- Bullet, numbered and task lists are **one** kind of block with an attribute, `kind`, not three. Yjs can't rename a block (decision 0013), so with three, changing the kind would replace the whole list and lose what someone else types in it. An attribute changes in place. The plan had three.
- `start` (the first number) and `checked` are kept when the kind changes, so changing back loses nothing.
- An item holds blocks, so it can have several paragraphs, a quote or further lists. Any block can come first: a stricter rule could make two people's edits invalid together, and the Yjs binding deletes what is invalid.
- The checkbox is part of every item, and styles show it in task lists only. ProseMirror keeps the items when the kind changes, so an item can't know when to add one.

## Keys

- **Tab** and **Shift+Tab** move items inside a list. Outside lists, Tab leaves the editor. In a list, press **Esc** first, or a document that is one long list would hold the keyboard.
- The checkbox is not a Tab stop: a long list would have hundreds. **Ctrl+Enter** checks the item the cursor is in.
- **Backspace** at the start of an item takes it out of the list, and a second one joins its text to the item above.

## Consequences

- Making a paragraph an item, taking it out and moving it a level still replace the block, with the limit of decision 0013. Changing the kind, checking a task and typing are safe.
- An ordered list that is split starts again at 1. Continuing the numbers needs a link between lists, as Word has, and can come with DOCX export.
- On touch, a checkbox reacts in an area 44 px wide, but only as high as its line. More would reach into the items above and below, and taller lines would move text to other pages.
- Phones have no Tab key. There the indent buttons of the toolbar move an item a level ([decision 0016](0016-paragraph-format.md)).
