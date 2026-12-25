# @nib0-ui/editor

nib0's document editor as an Angular library. Not published yet.

```ts
import { Editor } from '@nib0-ui/editor';
import { createExtension, DEFAULT_EXTENSIONS } from '@nib0-ui/editor/core';
import type { Command } from 'prosemirror-state';

const insertDate: Command = (state, dispatch) => {
  dispatch?.(state.tr.insertText(new Date().toLocaleDateString()));
  return true;
};
const date = createExtension({ name: 'date', shortcuts: { 'Mod-Shift-d': insertDate } });

@Component({
  imports: [Editor],
  template: `
    <button (click)="editor.service.run(insertDate)">Date</button>
    <nib-editor #editor label="Letter" [extensions]="extensions" />
  `,
})
export class Letter {
  protected readonly insertDate = insertDate;
  protected readonly extensions = [...DEFAULT_EXTENSIONS, date];
}
```

| Entry point                     | Holds                                                                                                                                                                           |
| ------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `@nib0-ui/editor`               | `<nib-editor>`                                                                                                                                                                  |
| `@nib0-ui/editor/core`          | Extensions and `EditorService`                                                                                                                                                  |
| `@nib0-ui/editor/collab`        | `collaboration(ydoc)`: live editing with Yjs                                                                                                                                    |
| `@nib0-ui/editor/toolbar`       | `<nib-toolbar [service]="editor.service" />` and `<nib-status-bar>`                                                                                                             |
| `@nib0-ui/editor/toolbar/menus` | `<nib-find-bar>`, `<nib-floating-menu>`, `<nib-slash-menu>`, `<nib-link-menu>`, `<nib-table-tools>` and `<nib-image-tools>`. An app can load them after the text, with `@defer` |
| `@nib0-ui/editor/styles/*`      | Design tokens, fonts and text styles                                                                                                                                            |

Images need a place for their files, so they are not in `DEFAULT_EXTENSIONS`. Add `images(store)` with an `ImageStore` of your own.

Ctrl+F opens the find bar while the focus is in the text. For the rest of the page, pass its `keydown` events to `press(event)` of `<nib-find-bar>`.

How extensions work, and why: [decision 0010](../../docs/decisions/0010-editor-extensions.md).
