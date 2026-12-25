# @inkframe-ui/editor

Inkframe's document editor as an Angular library. Not published yet.

```ts
import { Editor } from '@inkframe-ui/editor';
import { createExtension, DEFAULT_EXTENSIONS } from '@inkframe-ui/editor/core';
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
    <ink-editor #editor label="Letter" [extensions]="extensions" />
  `,
})
export class Letter {
  protected readonly insertDate = insertDate;
  protected readonly extensions = [...DEFAULT_EXTENSIONS, date];
}
```

| Entry point                    | Holds                                                                  |
| ------------------------------ | ---------------------------------------------------------------------- |
| `@inkframe-ui/editor`          | `<ink-editor>`                                                         |
| `@inkframe-ui/editor/core`     | Extensions and `EditorService`                                         |
| `@inkframe-ui/editor/collab`   | `collaboration(ydoc)`: live editing with Yjs                           |
| `@inkframe-ui/editor/toolbar`  | `<ink-toolbar [service]="editor.service" />` and `<ink-floating-menu>` |
| `@inkframe-ui/editor/styles/*` | Design tokens, fonts and text styles                                   |

How extensions work, and why: [decision 0010](../../docs/decisions/0010-editor-extensions.md).
