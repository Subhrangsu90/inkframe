# 0015: Links, colors, fonts and sizes

**Date:** 2026-12-25

## Decision

- Document format version 5 adds `link`, `font_family`, `font_size`, `highlight`, `text_color`, `small`, `subscript` and `superscript`. Older documents are valid as they are.
- **Names, not values.** Colors and fonts are stored by name, and the styles find the value. So both themes can differ, and nothing from a document reaches a style unchecked. A size is a number of points from 6 to 96, in half points as in Word.
- **Order of the formats**, from the outside: link, font, size, highlight, color, the rest. A link with some bold words is one link, a highlight is as high as its text, and a line under text has the text's color.
- **Links** lead only to `http`, `https`, `mailto` and `tel`. The format checks this itself, so an unsafe address is refused by the editor, by paste and by the server.
- Subscript and superscript don't exclude each other in the format, because two people can add both at once (as for inline code). The commands remove the other one.
- **Pasted colors** become the closest of the 20 by how different they look (Oklab). Almost black counts as normal text, almost white is dropped. Sizes and fonts from other programs are dropped.
- **Enter** goes on with the same font, size, color and so on, as in Word. Not after a heading and not for inline code.

## Fonts

- The Word fonts show in Arimo, Carlito, Caladea, Gelasio, Tinos and Cousine, from the `@fontsource` packages. Arimo, Tinos and Cousine have the same letter widths as Liberation Sans, Serif and Mono, which the plan named.
- They show also where the Word font is installed, so lines break the same on every computer.
- A browser downloads a font when a page uses it. The list of fonts uses all nine, so opening it for the first time loads about 0.1 MB.
- The files cover Latin letters, like those of IBM Plex.

## Fields outside the text

The size and the address of a link are typed in a field, so the text loses the focus. The browser then stops drawing the selection. The toolbar draws it itself with the CSS Custom Highlight API; a browser without that only doesn't show it.

## Consequences

- When two people color overlapping words at the same moment, Yjs can leave a part of them without a color. Both see the same, and the document stays valid.
- Text that is smaller than its paragraph doesn't bring its lines closer together. Line spacing is PAR-03.
- On a highlight, links have the color of normal text and keep their line, because mulberry is too weak on some highlights in the dark theme.
- An empty paragraph forgets the font chosen for it when the cursor leaves it.
