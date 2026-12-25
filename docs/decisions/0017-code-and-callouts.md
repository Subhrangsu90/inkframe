# 0017: Code blocks and callouts

**Date:** 2026-12-25

## Decision

- Document format version 7 adds `code_block` and `callout`. Older documents are valid as they are.
- **Code is one text with line breaks in it**, without formats. Its language, line numbers and wrapping are attributes, and so is the kind of a callout. Changing an attribute is safe while someone else types in the block.
- **15 languages:** Bash, C and C++, C#, CSS, Go, HTML, Java, JavaScript, JSON, PHP, Python, Rust, SQL, TypeScript and YAML. Other names for them work too, such as `ts`. Code in any other language is plain text.
- A callout holds blocks, as a quote does. The names GitHub uses work: `NOTE` and `IMPORTANT` are information, `TIP` is success and `CAUTION` is danger.

## Colors of code

- `highlight.js` finds the parts. It knows all 15 languages, needs no `eval`, and is small. It is a file of its own (27 kB), loaded only when a document has code in one of the languages.
- The browser paints the colors, with the [CSS Custom Highlight API](https://developer.mozilla.org/en-US/docs/Web/API/CSS_Custom_Highlight_API). Nothing is added to the document or to the page. It needs Chrome 105, Safari 17.2 or Firefox 140. In older browsers code has one color.
- ProseMirror's own way, an element around each colored word, was tried first. With each key it copies the rest of the code for each of those words. Typing in 400 lines took 38 ms for each key, and about 15 to 22 ms now.
- Only what is on the screen has colors, with one more screen above and below, because the browser places all of them again after each change. Printing colors everything.
- Up to 1,500 letters get new colors with each key. In longer code the colors move with the text, and are new when the typing pauses for a quarter of a second. Code over 50,000 letters stays in one color.

## Line numbers

They are beside the text, not in it, where they get in the way of the cursor. A line that wraps has a hidden copy of its text next to its number, so both are as high.

## Keys in code

- Enter keeps the space at the start of the line. Tab and Shift+Tab move the selected lines.
- Ctrl+Enter leaves the block, and so does a third Enter at its end, for phones. An arrow key at the edge of the document makes a paragraph there.
- Backspace at the start makes it normal text. It never joins the text above.

## Controls inside a block

- The language and the kind of a callout use the browser's own list (`select`). It works with touch, the keyboard and screen readers, and needs no code of ours.
- Firefox has no Tab stops inside an editor, and a long document would have hundreds. So Esc and then Tab goes to the controls of the block with the cursor, in every browser. Tab goes on, and Esc goes back to the text. From other text, Tab leaves the editor, as before.

## Consequences

- When one person turns a paragraph into code while another types in it, those words are lost, as with every change of style (decision 0013).
- The design has no buttons for line numbers and wrapping, but says a writer can turn wrapping on. They are in the bar of the block, next to "Copy code".
- The toolbar has 27 items now. At 1280 px the last two, code and callout, are in "More tools".
- Turning a list into code is not possible in one step.
