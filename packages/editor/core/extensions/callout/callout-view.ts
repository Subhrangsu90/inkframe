import { CALLOUT_KINDS, type CalloutKind } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import type { NodeViewConstructor } from 'prosemirror-view';
import { changeAttribute, connectKeys, createChoice, createIcon } from '../../node-view-controls';

const CIRCLE = 'M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0';
const KINDS: Readonly<Record<CalloutKind, { label: string; icon: string }>> = {
  info: { label: 'Information', icon: `${CIRCLE}M12 16v-4M12 8h.01` },
  success: { label: 'Success', icon: `${CIRCLE}M16 9l-5.5 5.5L8 12` },
  warning: {
    label: 'Warning',
    icon: 'M21.73 18l-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3M12 9v4M12 17h.01',
  },
  danger: {
    label: 'Danger',
    icon: 'M12 16h.01M12 8v4M15.312 2a2 2 0 0 1 1.414.586l4.688 4.688A2 2 0 0 1 22 8.688v6.624a2 2 0 0 1-.586 1.414l-4.688 4.688a2 2 0 0 1-1.414.586H8.688a2 2 0 0 1-1.414-.586l-4.688-4.688A2 2 0 0 1 2 15.312V8.688a2 2 0 0 1 .586-1.414l4.688-4.688A2 2 0 0 1 8.688 2z',
  },
};

/** A callout with its icon. A list of the kinds lies over the icon, and can't be seen itself. */
export const calloutView: NodeViewConstructor = (callout, view, getPos) => {
  const { ownerDocument } = view.dom;
  const dom = ownerDocument.createElement('div');
  const controls = ownerDocument.createElement('span');
  const contentDOM = ownerDocument.createElement('div');
  const icon = createIcon(dom, '');
  const kinds = createChoice(
    view,
    'Kind of callout',
    CALLOUT_KINDS.map((kind) => ({ value: kind, label: KINDS[kind].label })),
    (kind) => changeAttribute(view, getPos, 'kind', kind),
  );
  dom.setAttribute('role', 'note');
  controls.className = 'nib-callout-kind';
  controls.contentEditable = 'false';
  controls.append(icon.svg, kinds);
  connectKeys(view, controls);
  dom.append(controls, contentDOM);

  const show = (node: Node) => {
    const kind = node.attrs['kind'] as CalloutKind;
    dom.dataset['callout'] = kind;
    dom.ariaLabel = KINDS[kind].label;
    icon.draw(KINDS[kind].icon);
    kinds.value = kind;
  };
  show(callout);

  return {
    dom,
    contentDOM,
    update(node) {
      if (node.type !== callout.type) return false;
      show(node);
      return true;
    },
    stopEvent: ({ target }) => controls.contains(target as Element),
    ignoreMutation: (mutation) =>
      mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
  };
};
