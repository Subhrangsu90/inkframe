# Menu

A list of actions, or the slash menu for inserting blocks.

**You provide** items with an icon, a name, and a shortcut where one exists.

- Group related items with a line. Put deleting last.
- Arrow keys move, Enter chooses, Esc closes and returns focus.
- The slash menu keeps focus in the document. Set `role="listbox"` on it and `aria-activedescendant` on the editor.
- The row under the pointer or the arrow keys uses `nib-hover`. The current choice uses `aria-checked` and mulberry.
