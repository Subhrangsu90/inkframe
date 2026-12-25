import type { Command, EditorState } from 'prosemirror-state';

/** From left to right. Inside a group, buttons keep the order of their extensions. */
export const TOOLBAR_GROUPS = ['history', 'marks'] as const;
export type ToolbarGroup = (typeof TOOLBAR_GROUPS)[number];

/** A button that an extension puts in the toolbar. */
export interface ToolbarButton {
  /** Unique in one editor. */
  readonly name: string;
  readonly label: string;
  /** The `d` of an SVG path, drawn as a line on a 24 × 24 grid. */
  readonly icon: string;
  readonly group: ToolbarGroup;
  /** Only shown. The extension's `shortcuts` makes it work. */
  readonly shortcut?: string;
  /** Called without `dispatch` to find out whether the button applies. It must change nothing then. */
  readonly command: Command;
  /** For a button that switches something on and off. */
  readonly isActive?: (state: EditorState) => boolean;
}

/** The two history buttons, for whichever extension keeps the history. Icons: Lucide, ISC licence. */
export const historyButtons = (undo: Command, redo: Command): readonly ToolbarButton[] => [
  {
    name: 'undo',
    label: 'Undo',
    icon: 'M9 14 4 9l5-5M4 9h10.5a5.5 5.5 0 0 1 0 11H11',
    group: 'history',
    shortcut: 'Mod-z',
    command: undo,
  },
  {
    name: 'redo',
    label: 'Redo',
    icon: 'M15 14l5-5-5-5M20 9H9.5a5.5 5.5 0 0 0 0 11H13',
    group: 'history',
    shortcut: 'Mod-y',
    command: redo,
  },
];
