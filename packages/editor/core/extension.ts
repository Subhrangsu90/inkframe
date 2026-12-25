import type { MarkSpec, NodeSpec, Schema } from 'prosemirror-model';
import type { InputRule } from 'prosemirror-inputrules';
import type { Command, Plugin } from 'prosemirror-state';
import type { NodeViewConstructor } from 'prosemirror-view';
import type { SlashItem } from './slash-item';
import type { ToolbarItem } from './toolbar-button';

/**
 * One feature of the editor. Extensions run in the order they are listed.
 *
 * Commands must find node and mark types in `state.schema`, never import them:
 * ProseMirror compares types by identity, and an extension can change the schema.
 */
export interface EditorExtension {
  /** Unique in one editor. */
  readonly name: string;

  /** Names of extensions to leave out when this one is present. */
  readonly replaces?: readonly string[];

  /**
   * Kinds of content that `@nib0-ui/model` doesn't have. Its own kinds are
   * always there, so no list of extensions can lose part of a document.
   */
  readonly nodes?: Readonly<Record<string, NodeSpec>>;
  readonly marks?: Readonly<Record<string, MarkSpec>>;

  /**
   * Keys such as `Mod-b`. Several extensions may use one key: they are asked in
   * order until one returns true.
   */
  readonly shortcuts?: Readonly<Record<string, Command>>;

  /** Text that changes as it is typed. Backspace right after takes it back. */
  readonly inputRules?: (schema: Schema) => readonly InputRule[];

  /** Called once per editor. The plugins keep their state when other extensions change. */
  readonly plugins?: () => readonly Plugin[];

  /** How nodes are drawn. The first extension that draws a node wins. */
  readonly nodeViews?: Readonly<Record<string, NodeViewConstructor>>;

  /** Buttons and lists of choices for `<nib-toolbar>`. */
  readonly toolbar?: readonly ToolbarItem[];

  /** Blocks for `<nib-slash-menu>`. */
  readonly slashItems?: readonly SlashItem[];
}

/** Checks an extension's type where it is written. */
export const createExtension = (extension: EditorExtension): EditorExtension => extension;
