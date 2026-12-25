/** The part of the window in which the text scrolls, without a phone's keyboard. */
export function visibleArea(element: HTMLElement) {
  const { visualViewport: view } = window;
  const top = view?.offsetTop ?? 0;
  const area = { top, left: 0, right: innerWidth, bottom: top + (view?.height ?? innerHeight) };
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const rect = box.getBoundingClientRect();
    area.top = Math.max(area.top, rect.top);
    area.left = Math.max(area.left, rect.left);
    area.right = Math.min(area.right, rect.right);
    area.bottom = Math.min(area.bottom, rect.bottom);
  }
  return area;
}
