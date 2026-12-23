Inkframe is a document editor for the browser. It opens Word files, lets people write together and prints what they see. The design idea is **a sheet of paper on a cool desk**: the page is the brightest thing on screen, and everything around it stays quiet.

## Five rules

1. **The page comes first.** Only the page, menus, dialogs, cards and fields use `if-page`. Bars and panels use `if-panel`. The area around the page uses `if-desk`.
2. **Mulberry is rare.** Use `if-accent` for the one main button on a screen and for checked controls. Use `if-accent-text` on `if-accent-soft` for the active tool or selected row. Never use it for decoration.
3. **Color never works alone.** Status, errors, suggestions and people always have an icon, a word or a line style too.
4. **Say it plainly.** Tell people what happened and what they can do next.
5. **Works by keyboard and touch.** Everything has a visible focus ring, and touch controls are at least `if-size-touch`.

## Color

| Job | Use |
| --- | --- |
| Main text | `if-text` on any surface |
| Secondary text | `if-muted` on `if-desk`, `if-panel`, `if-page` or `if-hover` |
| Main button | `if-accent` with `if-on-accent` text |
| Links | `if-accent-text`, always underlined in documents |
| Field and checkbox outlines | `if-control` |
| Dividers | `if-line`, never as the only edge of a control |
| Deleting | `if-danger` with `if-on-danger`; the button names what it deletes |
| People | `if-person-1` to `if-person-8` with `if-on-person`, always with a name |

- Text is at least 4.5:1 and control outlines at least 3:1 in both themes.
- Mulberry and the danger red can look alike to some people. That is why danger buttons always carry a full label.
- In dark, the page is lighter than the desk. Prints and exports always use the light values.
- Do not put raw color values in components. Use a token.

## Type

- **IBM Plex Sans** is the interface font. Use `ui-body` by default, `ui-strong` for buttons and names, `ui-small` in menus and comments, `ui-caption` in the status bar.
- Writers choose from **Plex Sans**, **Plex Serif** and **Plex Mono** for a whole document. New documents start in `doc-normal`: 11 pt with 1.15 spacing.
- Interface sizes are in pixels. Document sizes are in points, as in Word.
- Use two weights in the interface: 400 and 600.
- The font files here cover Latin letters. Add the matching Plex files for other scripts, such as Plex Sans Devanagari, before supporting them. Plex has no Bengali; pair it with Noto Sans Bengali.

## Space, shape and depth

- Space in steps of 4px, from `if-space-1` to `if-space-16`.
- The page has square corners (`if-radius-page`). Controls use `if-radius-control`. Menus, dialogs, cards and banners use `if-radius-surface`. Only avatars, switches and counts are round.
- There are two shadows: `if-shadow-page` under the page and `if-shadow-menu` under things that float. Separate everything else with `if-line`.

## Focus and motion

- Focus is a 2px solid ring in `if-accent-text`, 2px away from the control. Never remove it.
- Motion takes 120 to 180ms and only shows where something came from. Turn it off when the person prefers reduced motion.

## Words

Write in sentence case. Talk to the person as "you". Start buttons with a verb. No exclamation marks, no emoji, no jokes about lost work.

| Instead of | Write |
| --- | --- |
| Error 409 | Your changes weren’t saved. Storage is full. |
| Are you sure? | Delete “Old draft” for good? |
| OK | Delete document |
| No data | No documents yet |
| Please wait… | Importing… |

Say "document", not "file", except for Word files. Say "Saved" only when the server has stored the edit.

## Icons

Use Lucide, drawn as lines, 18px with a 1.75 line. Icons take the color of the text beside them. An icon alone needs a label and a tooltip.

## Name and logo

There is no logo yet. Set the name "Inkframe" in Plex Sans at weight 600. Do not draw a mark to fill the gap.

## Layout

| Part | Size |
| --- | --- |
| Title bar | `if-size-titlebar`, 48px on phones |
| Toolbar | `if-size-toolbar` |
| Outline and sidebar | `if-size-outline` |
| Side panel | `if-size-panel` |
| Status bar | `if-size-statusbar` |

Under 1280px the outline starts closed. Under 1024px the side panel covers the page. Under 768px the page fills the screen, panels become sheets, and the ruler and status bar are hidden.

## Using it in Angular

- Every token is a CSS variable with the same name: `if-accent` is `--if-accent`. Set `data-theme="light"` or `data-theme="dark"` on `<html>`.
- `components/bundle.css` holds the component styles. Wrap the interface in an element with the class `if`.
- The previews are plain HTML with these classes. Copy the markup into the matching Angular component and add the behavior its guidelines describe.
