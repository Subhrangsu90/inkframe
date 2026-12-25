import type { Command, EditorState } from 'prosemirror-state';

/** From left to right. Inside a group, items keep the order of their extensions. */
export const TOOLBAR_GROUPS = [
  'history',
  'style',
  'font',
  'marks',
  'moreMarks',
  'paragraph',
  'lists',
  'link',
  'insert',
  'find',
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
  /** Shown instead of the current choice. The same kind of path as for a button. */
  readonly icon?: string;
  /** Only shown. The extension's `shortcuts` makes it work. */
  readonly shortcut?: string;
  /** For options with a swatch: how many are in a row. */
  readonly columns?: number;
  readonly options: readonly ToolbarOption[];
}

export interface ToolbarOption {
  /** Unique in its list. */
  readonly name: string;
  readonly label: string;
  /** The CSS font its label is shown in. */
  readonly font?: string;
  /** A CSS color. The option is then a square of it, and the label its name. */
  readonly swatch?: string;
  /** Only shown. The extension's `shortcuts` makes it work. */
  readonly shortcut?: string;
  /** As for a button: it must change nothing without `dispatch`. */
  readonly command: Command;
  readonly isActive: (state: EditorState) => boolean;
}

/** A number that can be typed or chosen from a list, such as the size of text. */
export interface ToolbarNumber {
  /** Unique in one editor. */
  readonly name: string;
  readonly label: string;
  readonly group: ToolbarGroup;
  readonly choices: readonly number[];
  /** Undefined when the selected text has several. */
  readonly value: (state: EditorState) => number | undefined;
  /** Makes the closest allowed number of what was typed. */
  readonly setValue: (value: number) => Command;
}

export type ToolbarItem = ToolbarButton | ToolbarSelect | ToolbarNumber;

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
