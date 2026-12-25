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

| Entry point                | Holds                                                                                                                              |
| -------------------------- | ---------------------------------------------------------------------------------------------------------------------------------- |
| `@nib0-ui/editor`          | `<nib-editor>`                                                                                                                     |
| `@nib0-ui/editor/core`     | Extensions and `EditorService`                                                                                                     |
| `@nib0-ui/editor/collab`   | `collaboration(ydoc)`: live editing with Yjs                                                                                       |
| `@nib0-ui/editor/toolbar`  | `<nib-toolbar [service]="editor.service" />`, `<nib-floating-menu>`, `<nib-slash-menu>`, `<nib-link-menu>` and `<nib-table-tools>` |
| `@nib0-ui/editor/styles/*` | Design tokens, fonts and text styles                                                                                               |

How extensions work, and why: [decision 0010](../../docs/decisions/0010-editor-extensions.md).
