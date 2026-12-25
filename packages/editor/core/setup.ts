import { schema as documentSchema } from '@nib0-ui/model';
import { baseKeymap } from 'prosemirror-commands';
import { inputRules, undoInputRule } from 'prosemirror-inputrules';
import { keymap } from 'prosemirror-keymap';
import { Node, Schema } from 'prosemirror-model';
import { EditorState, Plugin, Selection } from 'prosemirror-state';
import type { NodeViewConstructor } from 'prosemirror-view';
import type { EditorExtension } from './extension';
import { keepingBlockFormat } from './block-state';
import { keepingFormat } from './text-style';
import { typeOverAll } from './type-over-all';

/** What a list of extensions adds up to, for one editor. */
export interface EditorSetup {
  readonly extensions: readonly EditorExtension[];
  readonly schema: Schema;
  readonly plugins: readonly Plugin[];
  /** The plugins each extension made for this editor. */
  readonly made: ReadonlyMap<EditorExtension, readonly Plugin[]>;
}

/** Give the editor's current setup as `previous`, so that unchanged extensions keep their state. */
export function createSetup(
  extensions: readonly EditorExtension[],
  previous?: EditorSetup,
): EditorSetup {
  const used = withoutReplaced(extensions);
  const schema = createSchema(used, previous);

  const made = new Map(
    used.map((extension) => [extension, previous?.made.get(extension) ?? makePlugins(extension)]),
  );
  const rules = used.flatMap((extension) => extension.inputRules?.(schema) ?? []);
  const plugins = [
    // First, or another Backspace shortcut would run before it.
    ...(rules.length ? [keymap({ Backspace: undoInputRule }), inputRules({ rules })] : []),
    ...[...made.values()].flat(),
    ...nodeViewPlugins(used),
    typeOverAll(),
    // Last, so every extension can handle Enter and the other plain keys first.
    keymap({ ...baseKeymap, Enter: keepingFormat(keepingBlockFormat(baseKeymap['Enter'])) }),
  ];
  return { extensions, schema, plugins, made };
}

/**
 * The state after changing to another setup, or null when the open document has
 * content the new setup doesn't know. Changing anyway would delete that content.
 */
export function changeSetup(state: EditorState, setup: EditorSetup): EditorState | null {
  const plugins = [...setup.plugins];
  if (setup.schema === state.schema) return state.reconfigure({ plugins });
  try {
    const doc = Node.fromJSON(setup.schema, state.doc.toJSON());
    doc.check();
    const selection = Selection.fromJSON(doc, state.selection.toJSON());
    return EditorState.create({ doc, selection, plugins });
  } catch {
    return null;
  }
}

function withoutReplaced(extensions: readonly EditorExtension[]): EditorExtension[] {
  const names = new Set<string>();
  for (const { name } of extensions) {
    if (names.has(name)) throw new Error(`Two editor extensions are named "${name}".`);
    names.add(name);
  }
  const replaced = new Set(extensions.flatMap((extension) => extension.replaces ?? []));
  return extensions.filter((extension) => !replaced.has(extension.name));
}

function createSchema(extensions: readonly EditorExtension[], previous?: EditorSetup): Schema {
  const adding = extensions.filter((extension) => extension.nodes || extension.marks);
  // The shared schema itself, because ProseMirror compares schemas by identity.
  if (!adding.length) return documentSchema;

  const before = previous && [...previous.made.keys()].filter((e) => e.nodes || e.marks);
  if (before?.length === adding.length && before.every((e, i) => e === adding[i])) {
    return previous!.schema;
  }

  let { nodes, marks } = documentSchema.spec;
  for (const extension of adding) {
    for (const name of Object.keys({ ...extension.nodes, ...extension.marks })) {
      if (nodes.get(name) || marks.get(name)) {
        throw new Error(`The extension "${extension.name}" adds "${name}", which already exists.`);
      }
    }
    // Added at the end, so a paragraph stays the default block.
    nodes = nodes.append({ ...extension.nodes });
    marks = marks.append({ ...extension.marks });
  }
  return new Schema({ nodes, marks });
}

const makePlugins = (extension: EditorExtension): readonly Plugin[] => [
  ...(extension.shortcuts ? [keymap({ ...extension.shortcuts })] : []),
  ...(extension.plugins?.() ?? []),
];

function nodeViewPlugins(extensions: readonly EditorExtension[]): Plugin[] {
  const nodeViews: Record<string, NodeViewConstructor> = {};
  for (const extension of extensions) {
    for (const [name, view] of Object.entries(extension.nodeViews ?? {})) nodeViews[name] ??= view;
  }
  return Object.keys(nodeViews).length ? [new Plugin({ props: { nodeViews } })] : [];
}
