import { Plugin } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';

/** The `d` of an SVG path, drawn as a line on a 24 × 24 grid. Styles set its size. */
export function createIcon({ ownerDocument }: HTMLElement, d: string) {
  const namespace = 'http://www.w3.org/2000/svg';
  const svg = ownerDocument.createElementNS(namespace, 'svg');
  const path = ownerDocument.createElementNS(namespace, 'path');
  svg.setAttribute('viewBox', '0 0 24 24');
  svg.setAttribute('aria-hidden', 'true');
  svg.append(path);
  const draw = (next: string) => path.setAttribute('d', next);
  draw(d);
  return { svg, draw };
}

/** Changes one attribute of the block a node view draws. What others type there is kept. */
export function changeAttribute(
  view: EditorView,
  getPos: () => number | undefined,
  name: string,
  value: unknown,
): void {
  const pos = getPos();
  if (pos === undefined || !view.editable) return;
  view.dispatch(view.state.tr.setNodeAttribute(pos, name, value));
}

/**
 * The browser's own list of choices, for a setting of one block. After a choice with
 * the mouse or a finger the text has the focus again. With the keyboard it stays here.
 */
export function createChoice(
  view: EditorView,
  label: string,
  choices: readonly { value: string; label: string }[],
  choose: (value: string) => void,
): HTMLSelectElement {
  const select = view.dom.ownerDocument.createElement('select');
  select.ariaLabel = label;
  select.title = label;
  for (const { value, label } of choices) select.add(new Option(label, value));
  let pointer = false;
  select.addEventListener('pointerdown', () => (pointer = true));
  select.addEventListener('keydown', () => (pointer = false));
  select.addEventListener('change', () => {
    choose(select.value);
    if (pointer) view.focus();
  });
  return select;
}

/**
 * Makes the controls of a block work with the keyboard. They are no Tab stops of their
 * own: Firefox has none inside an editor, and a long document would have hundreds. Esc
 * and then Tab goes to them from the text of their block. Tab goes on to the next, and
 * after the last one, or with Esc, back to the text.
 */
export function connectKeys(view: EditorView, controls: HTMLElement): void {
  const all = [...controls.querySelectorAll<HTMLElement>('select, button')];
  for (const control of all) control.tabIndex = -1;
  controls.dataset['controls'] = '';
  controls.addEventListener('keydown', (event) => {
    if (event.key === 'Escape') return view.focus();
    if (event.key !== 'Tab' || event.ctrlKey || event.altKey || event.metaKey) return;
    event.preventDefault();
    const next = all[all.indexOf(event.target as HTMLElement) + (event.shiftKey ? -1 : 1)];
    if (next) next.focus();
    else view.focus();
  });
}

/** Esc and then Tab in a block of this type goes to its controls. */
export const controlsKey = (name: string): Plugin => {
  let escaped = false;
  return new Plugin({
    props: {
      handleKeyDown(view, { key, shiftKey }) {
        const goes = escaped && key === 'Tab' && !shiftKey && view.editable;
        escaped = key === 'Escape';
        if (!goes) return false;
        const { $from } = view.state.selection;
        for (let depth = $from.depth; depth > 0; depth--) {
          if ($from.node(depth).type.name !== name) continue;
          const block = view.nodeDOM($from.before(depth)) as HTMLElement | null;
          block?.querySelector<HTMLElement>('[data-controls] > select')?.focus();
          return true;
        }
        return false;
      },
    },
  });
};
