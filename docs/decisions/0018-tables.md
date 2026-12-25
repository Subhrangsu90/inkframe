# 0018: Tables

**Date:** 2026-12-25

## Decision

- Document format version 8 adds `table`, `table_row` and `table_cell`. Older documents are valid as they are.
- **A table stands directly in the document**, not in a quote, a callout, a list or another table. A cell holds the same blocks as a quote.
- **Widths are shares of the table**, in parts of 100, kept once on the table. A table is always as wide as the text, so it fits on every screen and on paper. New columns get the average.
- **A header is an attribute of a cell**, and the app turns it on for the whole first row. Such cells are real header cells (`<th>`).
- A cell color is one of the eight highlight colors, by name, so it works in both themes.
- Merged cells that are pasted stay merged. Merging and splitting them in the app comes in Phase 5.

## What comes from prosemirror-tables

Selecting cells, copying and pasting them, and adding and deleting rows and columns. These parts are our own:

- **Repair.** The package repairs uneven tables in every open editor at once. With two people both would add the missing cell. Here only the person whose own change left a table uneven repairs it, or the next person who changes it. Missing cells are added at the end of a row, so that no text moves.
- **Column widths.** The package keeps pixels on every cell of a column, so one drag is a change in each row.
- **Triple click** selects a paragraph, as everywhere else, not the cell.

## Tools

- Three handles beside the table: for the column, the row and the whole table. They belong to the cell under the mouse, or else the one with the cursor. Pressing one selects that part, so the toolbar works on all of it, and opens a menu. A handle never covers its cell.
- On touch screens and narrow windows there is no room beside a table. One larger button has all the actions.
- With the keyboard, Esc and then Tab goes to the handles, as to the controls of code and callouts (decision 0017).
- Dragging a border changes two columns. "Make column wider" and "narrower" do it without a mouse.
- Under 768 px a table with many columns scrolls sideways by itself. The page doesn't.

## Two people

- Typing in different cells, and one person typing while another adds or deletes rows, is safe.
- If one person adds a row while another adds a column, the new row is one cell short until someone changes the table. A column in the middle can then leave the text of that row one place to the left.
- Selected cells stay selected when someone else types. The library that links the editor to Yjs would turn them into a text selection.

## Consequences

- When a style such as a heading or a list is chosen with cells selected, it applies in every cell by itself.
- The toolbar has 29 items. At 1280 px code, callout, table and cell color are in "More tools". The slash menu has the table too.
- Pasting keeps only nib0's own cell colors.
- The editor is 14 kB larger (compressed).
