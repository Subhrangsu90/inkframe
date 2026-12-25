import { columnShares } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import { TableMap } from 'prosemirror-tables';
import type { NodeViewConstructor } from 'prosemirror-view';
import { changeAttribute } from '../../node-view-controls';

/** The narrowest a column can be dragged, on the screen. */
const NARROWEST = 40;

/** Moves the border after a column. Only the columns beside it change. */
export function moveBorder(
  shares: readonly number[],
  column: number,
  by: number,
  narrowest: number,
): number[] {
  const both = shares[column] + shares[column + 1];
  const least = Math.min(narrowest, shares[column], shares[column + 1]);
  const width = Math.max(least, Math.min(shares[column] + by, both - least));
  return shares.map((share, index) => {
    if (index === column) return width;
    return index === column + 1 ? both - width : share;
  });
}

/**
 * A table with borders that can be dragged. The document is changed once, when the
 * border is let go. Without a mouse, the menu of a column does the same.
 */
export const tableView: NodeViewConstructor = (node, view, getPos) => {
  const { ownerDocument } = view.dom;
  const create = (tag: string) => ownerDocument.createElement(tag);
  const [dom, sheet, table, columns, body, grips] = [
    'div',
    'div',
    'table',
    'colgroup',
    'tbody',
    'div',
  ].map(create);
  dom.className = 'nib-table';
  grips.className = 'nib-table-grips';
  grips.contentEditable = 'false';
  grips.ariaHidden = 'true';
  table.append(columns, body);
  sheet.append(table, grips);
  dom.append(sheet);

  let shares: number[] = [];
  let drag: AbortController | null = null;

  const show = (next: readonly number[]) => {
    let left = 0;
    next.forEach((share, index) => {
      (columns.children[index] as HTMLElement).style.width = `${share}%`;
      left += share;
      const grip = grips.children[index] as HTMLElement | undefined;
      if (grip) grip.style.left = `${left}%`;
    });
  };
  const draw = (table: Node) => {
    const next = columnShares(table.attrs['widths'], TableMap.get(table).width);
    if (next.length === shares.length && next.every((share, i) => share === shares[i])) return;
    // Someone else changed the widths or the columns.
    drag?.abort();
    if (next.length !== shares.length) {
      columns.replaceChildren(...next.map(() => create('col')));
      grips.replaceChildren(...next.slice(1).map(() => create('div')));
      sheet.style.setProperty('--columns', String(next.length));
    }
    show((shares = next));
  };
  draw(node);

  // The text keeps the focus and its selection.
  grips.addEventListener('mousedown', (event) => event.preventDefault());
  grips.addEventListener('pointerdown', (event) => {
    const grip = event.target as HTMLElement;
    const column = [...grips.children].indexOf(grip);
    if (column < 0 || event.button !== 0 || !view.editable) return;
    const start = event.clientX;
    // In parts of the table, so it is right at any zoom.
    const { width } = table.getBoundingClientRect();
    const at = ({ clientX }: PointerEvent) =>
      moveBorder(shares, column, ((clientX - start) / width) * 100, (NARROWEST / width) * 100);

    drag?.abort();
    const { signal } = (drag = new AbortController());
    grip.setPointerCapture(event.pointerId);
    grip.classList.add('is-dragged');
    signal.addEventListener('abort', () => {
      grip.classList.remove('is-dragged');
      drag = null;
    });
    const cancel = () => {
      show(shares);
      drag?.abort();
    };
    grip.addEventListener('pointermove', (event) => show(at(event)), { signal });
    grip.addEventListener(
      'pointerup',
      (event) => {
        const next = columnShares(at(event), shares.length);
        const isMoved = next.some((share, index) => share !== shares[index]);
        drag?.abort();
        if (isMoved) changeAttribute(view, getPos, 'widths', next);
      },
      { signal },
    );
    grip.addEventListener('pointercancel', cancel, { signal });
    ownerDocument.addEventListener(
      'keydown',
      (event) => {
        if (event.key !== 'Escape') return;
        event.preventDefault();
        event.stopPropagation();
        cancel();
      },
      { signal, capture: true },
    );
  });

  return {
    dom,
    contentDOM: body,
    update(next) {
      if (next.type !== node.type) return false;
      draw(next);
      return true;
    },
    stopEvent: ({ target }) => grips.contains(target as globalThis.Node),
    ignoreMutation: (mutation) => mutation.type !== 'selection' && !body.contains(mutation.target),
    destroy: () => drag?.abort(),
  };
};
