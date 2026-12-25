/** One item of a list that another program wrote without its place in the list. */
export interface FlatItem {
  /** 1 is the outermost. */
  readonly level: number;
  readonly ordered: boolean;
  /** What its number or letter can mean, the most likely first. Empty when it isn't known. */
  readonly numbers: readonly number[];
  readonly item: HTMLLIElement;
}

/** Puts items that follow each other into lists inside lists. */
export function nestItems(items: readonly FlatItem[], doc: Document): HTMLElement[] {
  const roots: HTMLElement[] = [];
  const open: { level: number; ordered: boolean; number: number; list: HTMLElement }[] = [];
  for (const { level, ordered, numbers, item } of items) {
    while (open.length && open.at(-1)!.level > level) open.pop();
    const last = open.at(-1);
    const next = last && last.number + 1;
    if (
      last?.level === level &&
      last.ordered === ordered &&
      (!ordered || !numbers.length || numbers.includes(next!))
    ) {
      last.number = next!;
      last.list.append(item);
      continue;
    }
    if (last?.level === level) open.pop();
    const list = doc.createElement(ordered ? 'ol' : 'ul');
    const number = numbers[0] ?? 1;
    if (ordered && number !== 1) list.setAttribute('start', String(number));
    list.append(item);
    const parent = open.at(-1)?.list.lastElementChild;
    if (parent) parent.append(list);
    else roots.push(list);
    open.push({ level, ordered, number, list });
  }
  return roots;
}

/** Runs of elements that directly follow each other. */
function runs(elements: readonly Element[]): Element[][] {
  const result: Element[][] = [];
  for (const element of elements) {
    const run = result.at(-1);
    if (run && run.at(-1) === element.previousElementSibling) run.push(element);
    else result.push([element]);
  }
  return result;
}

const styleOf = (element: Element) => element.getAttribute('style') ?? '';
const LEVEL = /mso-list:\s*l\d+\s+level(\d)/i;

/** The number in "3.", "(b)", "iv." or "1.2.". An "i" can be the first or the ninth. */
function readNumbers(marker: string): number[] {
  const digits = /(\d+)\D*$/.exec(marker)?.[1];
  if (digits) return [Number(digits)];
  const letters = /([a-z]+)[^a-z]*$/i.exec(marker)?.[1]?.toLowerCase() ?? '';
  const numbers: number[] = [];
  if (/^[ivx]+$/.test(letters)) {
    const values = [...letters].map((letter) => ({ i: 1, v: 5, x: 10 })[letter]!);
    numbers.push(
      values.reduce((sum, value, i) => sum + (value < (values[i + 1] ?? 0) ? -value : value), 0),
    );
  }
  if (letters.length === 1) numbers.push(letters.charCodeAt(0) - 96);
  return numbers;
}

/** Word writes list items as paragraphs, with the bullet or the number as text. */
export function readWordLists(body: HTMLElement): void {
  const doc = body.ownerDocument;
  const items = [...body.querySelectorAll<HTMLElement>('[style*="mso-list"]')].filter((element) =>
    LEVEL.test(styleOf(element)),
  );
  const markers = new Map(
    items.map((element) => {
      const marker = [...element.querySelectorAll('span')].find((span) =>
        /mso-list:\s*ignore/i.test(styleOf(span)),
      );
      const text = marker?.textContent?.replaceAll('\u00a0', ' ').trim() ?? '';
      marker?.remove();
      return [element, text];
    }),
  );
  // The number of a heading is a part of what it says. Other text can point to it.
  for (const heading of items.filter(({ localName }) => /^h\d$/.test(localName))) {
    const text = markers.get(heading)!;
    if (/\d/.test(text)) heading.prepend(`${text} `);
    // It only makes room for the number.
    heading.style.marginLeft = '';
  }

  for (const run of runs(items.filter(({ localName }) => localName === 'p'))) {
    const flat = run.map((element): FlatItem => {
      const text = markers.get(element as HTMLElement)!;
      const item = doc.createElement('li');
      const paragraph = item.appendChild(doc.createElement('p'));
      paragraph.style.textAlign = (element as HTMLElement).style.textAlign;
      paragraph.append(...element.childNodes);
      // Word's round bullets of the second level are the letter "o".
      const ordered = /^\(?[\da-z.]+[.)\]:]$/i.test(text) || /^\d[\d.]*$/.test(text);
      return {
        level: Number(LEVEL.exec(styleOf(element))![1]),
        ordered,
        numbers: ordered ? readNumbers(text) : [],
        item,
      };
    });
    run[0]!.before(...nestItems(flat, doc));
    run.forEach((element) => element.remove());
  }
}

/** Word on the web writes a list of its own for each item, with the level beside it. */
export function readWordOnlineLists(body: HTMLElement): void {
  const doc = body.ownerDocument;
  for (const wrapper of body.querySelectorAll('.ListContainerWrapper')) {
    wrapper.replaceWith(...wrapper.childNodes);
  }
  const lists = [...body.querySelectorAll('ul, ol')].filter((list) =>
    list.querySelector(':scope > li[data-aria-level]'),
  );
  for (const run of runs(lists)) {
    const flat = run.flatMap((list) =>
      [...list.querySelectorAll<HTMLLIElement>(':scope > li')].map((item, index) => ({
        level: Number(item.dataset['ariaLevel']) || 1,
        ordered: list.localName === 'ol',
        numbers: [
          Number(item.dataset['ariaPosinset']) || Number(list.getAttribute('start') ?? 1) + index,
        ],
        item,
      })),
    );
    run[0]!.before(...nestItems(flat, doc));
    run.forEach((list) => list.remove());
  }
}

/** Google Docs and older web pages put a list directly in a list, not in an item of it. */
export function moveListsIntoItems(body: HTMLElement): void {
  // Word starts a new list for the inner items, and puts nothing before them.
  for (const list of body.querySelectorAll('ul + ul, ol + ol')) {
    const isInner = list.firstElementChild?.matches('ul, ol');
    if (!isInner) continue;
    list.previousElementSibling!.append(...list.childNodes);
    list.remove();
  }
  for (const list of body.querySelectorAll(':is(ul, ol) > :is(ul, ol)')) {
    const before = list.previousElementSibling;
    if (before?.localName === 'li') before.append(list);
    else list.replaceWith(...list.childNodes);
  }
}
