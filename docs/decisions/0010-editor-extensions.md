# 0010: Editor extensions

**Date:** 2026-12-25

## Decision

- An extension is a plain object made with `createExtension`: content (nodes and marks), shortcuts, input rules, plugins and node views. `<nib-editor>` takes a list of them, and each editor gets its own plugins.
- Extensions only add to the schema in `@nib0-ui/model`. That schema is always complete, whatever the list, because the Yjs binding deletes content it doesn't know. Built-in content is therefore defined in `model`, and its extension adds only behavior.
- Commands are ordinary ProseMirror commands that find types in `state.schema`. There is no list of command names: `editor.service.run(command)` and `can(command)` take the function itself, so types are checked and unused commands aren't loaded.
- The list can change while a document is open. Extensions that stay keep their state. If the document still has content from a removed one, the old list stays.
- `collaboration(ydoc)` is an extension that replaces `history`.
- The entry points import each other by package name, so `/core` exists once in an app.

## Consequences

- Content that only an extension defines works in an editor of its own, not in nib0's documents: the server checks those against `model` and holds back a merge with unknown content.
- ProseMirror restarts every plugin when the list changes. y-prosemirror's undo stops for good when that happens, so `/collab` starts it only once. Check this again when y-prosemirror is updated; `collaboration.spec.ts` covers it.
- An extension lists its toolbar buttons and lists of choices itself, so `<nib-toolbar>` always fits the editor it belongs to, and undo works the same with and without Yjs. A button's command is also called without `dispatch`, to see whether it applies, and must change nothing then.
- `<nib-floating-menu>` shows the toolbar's `marks` and `link` groups, so a text format needs no second definition.
- An extension lists its blocks for the slash menu as `slashItems`. The `slash_menu` extension only remembers that a `/` was typed and finds the text after it; `<nib-slash-menu>` shows the menu. It finds the `/` by the text before the cursor, not by a stored position, because y-prosemirror replaces the whole document for each change from someone else, and positions are lost.
- A slash item gets an empty paragraph. In a paragraph with other text, that text stays and the block comes below it. Changing existing text into another block is BM-03, in Phase 8.
- `EditorHooks`, the way for a plugin to reach Angular, joins the extension object when something needs it.
