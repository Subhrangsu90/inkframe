import type { EditorView } from 'prosemirror-view';
import { visibleArea } from './visible-area';

const GAP = 16;

/**
 * Brings a part of the text into sight. ProseMirror does that only while the text has
 * the focus. Text that is out of sight comes to the middle, so its surroundings show too.
 */
export function scrollToText(view: EditorView, { from, to }: { from: number; to: number }): void {
  const range = view.dom.ownerDocument.createRange();
  const start = view.domAtPos(from, 1);
  const end = view.domAtPos(to, -1);
  range.setStart(start.node, start.offset);
  range.setEnd(end.node, end.offset);

  const { node } = start;
  const element = node instanceof Element ? node : node.parentElement;
  // Sideways, in a long line of code or a wide table.
  for (let box = element; box && box !== view.dom; box = box.parentElement) {
    if (box.scrollWidth <= box.clientWidth) continue;
    if (!/auto|scroll/.test(getComputedStyle(box).overflowX)) continue;
    const text = range.getBoundingClientRect();
    const area = box.getBoundingClientRect();
    if (text.left < area.left) box.scrollLeft -= area.left - text.left + GAP;
    else if (text.right > area.right) box.scrollLeft += text.right - area.right + GAP;
  }

  const text = range.getBoundingClientRect();
  const area = visibleArea(view.dom);
  if (text.top >= area.top + GAP && text.bottom <= area.bottom - GAP) return;
  let box = view.dom.parentElement;
  while (box && !/auto|scroll/.test(getComputedStyle(box).overflowY)) box = box.parentElement;
  const scroller = box ?? view.dom.ownerDocument.scrollingElement;
  scroller?.scrollBy({ top: (text.top + text.bottom - area.top - area.bottom) / 2 });
}
