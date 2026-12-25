import type { Command, EditorState } from 'prosemirror-state';

/** From left to right. Inside a group, items keep the order of their extensions. */
export const TOOLBAR_GROUPS = [
  'history',
  'style',
  'marks',
  'paragraph',
  'lists',
  'insert',
] as const;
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

/** A list that shows the current choice, such as the style of a paragraph. */
export interface ToolbarSelect {
  /** Unique in one editor. */
  readonly name: string;
  /** What is chosen here. Also shown while no option is active. */
  readonly label: string;
  readonly group: ToolbarGroup;
  readonly options: readonly ToolbarOption[];
}

export interface ToolbarOption {
  /** Unique in its list. */
  readonly name: string;
  readonly label: string;
  /** Only shown. The extension's `shortcuts` makes it work. */
  readonly shortcut?: string;
  /** As for a button: it must change nothing without `dispatch`. */
  readonly command: Command;
  readonly isActive: (state: EditorState) => boolean;
}

export type ToolbarItem = ToolbarButton | ToolbarSelect;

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
