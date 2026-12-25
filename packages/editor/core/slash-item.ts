import type { Command } from 'prosemirror-state';

/** A block that an extension puts in the slash menu. */
export interface SlashItem {
  /** Unique in one editor. */
  readonly name: string;
  readonly label: string;
  /** A few words below the label. */
  readonly hint: string;
  /** The `d` of an SVG path, drawn as a line on a 24 × 24 grid. */
  readonly icon: string;
  /** Other words that find it, in lower case. */
  readonly keywords?: readonly string[];
  /**
   * Turns the empty paragraph with the cursor into the block. It is also called
   * without `dispatch`, to find out whether the block fits there: it must change
   * nothing then.
   */
  readonly command: Command;
  /**
   * For a block that needs an answer first, such as which image. It runs after `command`,
   * which then changes nothing itself.
   */
  readonly opens?: Command;
}
