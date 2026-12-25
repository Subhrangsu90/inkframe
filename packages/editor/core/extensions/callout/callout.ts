import { toCalloutKind } from '@nib0-ui/model';
import { InputRule } from 'prosemirror-inputrules';
import type { Command, EditorState } from 'prosemirror-state';
import { inEveryCell, toggleInCells } from '../../each-cell';
import { createExtension } from '../../extension';
import { controlsKey } from '../../node-view-controls';
import { blocksInside, toggleWrap } from '../../wrap-blocks';
import { calloutView } from './callout-view';

const isInCallout = inEveryCell((state: EditorState) => blocksInside(state, 'callout') !== null);

/** Puts the selected blocks in a callout, or takes them out of it. */
export const toggleCallout: Command = toggleInCells(toggleWrap('callout'), isInCallout);

const icon =
  'M15 14c.2-1 .7-1.7 1.5-2.5 1-.9 1.5-2.2 1.5-3.5A6 6 0 0 0 6 8c0 1 .2 2.2 1.5 3.5.7.7 1.3 1.5 1.5 2.5M9 18h6M10 22h4';

export const callout = createExtension({
  name: 'callout',
  inputRules: ({ nodes }) => [
    // As in Markdown: a quote that begins with "[!NOTE]" is a callout.
    new InputRule(/^\[!([a-z]+)\]$/i, (state, [, name], from, to) => {
      const { $from } = state.selection;
      const kind = toCalloutKind(name);
      if (!kind || $from.parent.type !== nodes['paragraph'] || $from.depth < 2) return null;
      if ($from.node(-1).type !== nodes['blockquote'] || $from.index(-1) > 0) return null;
      const quote = $from.before(-1);
      return state.tr.delete(from, to).setNodeMarkup(quote, nodes['callout'], { kind });
    }),
  ],
  plugins: () => [controlsKey('callout')],
  nodeViews: { callout: calloutView },
  toolbar: [
    {
      name: 'callout',
      label: 'Callout',
      icon,
      group: 'insert',
      command: toggleCallout,
      isActive: isInCallout,
    },
  ],
  slashItems: [
    {
      name: 'callout',
      label: 'Callout',
      hint: 'Make a note stand out',
      icon,
      keywords: ['note', 'tip', 'info', 'success', 'warning', 'danger', 'alert'],
      command: (state, dispatch) => !isInCallout(state) && toggleCallout(state, dispatch),
    },
  ],
});
