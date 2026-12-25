import { isFontSize, type Font } from '@nib0-ui/model';

/** The fonts nib0 has, by the names other programs write. The last ones have the same letter widths. */
const KNOWN: Readonly<Record<string, Font>> = {
  'ibm plex sans': 'plex-sans',
  'ibm plex serif': 'plex-serif',
  'ibm plex mono': 'plex-mono',
  arial: 'arial',
  calibri: 'calibri',
  cambria: 'cambria',
  'courier new': 'courier-new',
  georgia: 'georgia',
  'times new roman': 'times-new-roman',
  helvetica: 'arial',
  arimo: 'arial',
  carlito: 'calibri',
  caladea: 'cambria',
  courier: 'courier-new',
  cousine: 'courier-new',
  gelasio: 'georgia',
  times: 'times-new-roman',
  tinos: 'times-new-roman',
};
/** For a font nib0 doesn't have, the one of the same kind. */
const SAME_KIND: Readonly<Record<string, Font>> = { serif: 'plex-serif', monospace: 'plex-mono' };

const POINTS: Readonly<Record<string, number>> = {
  pt: 1,
  px: 0.75,
  in: 72,
  cm: 72 / 2.54,
  mm: 72 / 25.4,
};
/** 0 for anything else, such as a part of the size around it. */
export const toPoints = (length: string): number => {
  const [, number, unit] = /^([\d.]+)(pt|px|in|cm|mm)$/.exec(length.trim()) ?? [];
  return Number(number ?? 0) * (POINTS[unit!] ?? 0);
};

const namesOf = (family: string) =>
  family.split(',').map((name) => name.replace(/["']/g, '').trim().toLowerCase());
const toSize = (size: string) => Math.round(toPoints(size) * 2) / 2;

/** What text has without a choice of the writer, by the name of its block. */
export interface Defaults {
  readonly sizes: Readonly<Record<string, number>>;
  readonly font: string;
}

/** The sizes of nib0 itself, in points. Text that has them needs no size of its own. */
const OWN_SIZES: Defaults['sizes'] = { p: 11, h1: 20, h2: 16, h3: 13, h4: 11, h5: 10, h6: 10 };

export const DOCS_DEFAULTS: Defaults = {
  sizes: { p: 11, h1: 20, h2: 16, h3: 14, h4: 12, h5: 11, h6: 11 },
  font: 'arial',
};

/** Word writes its styles in front of the text, and on the text only what differs. */
export function readWordDefaults(html: string): Defaults {
  const styles = /<style[^>]*>([\s\S]*?)<\/style>/i.exec(html)?.[1] ?? '';
  const sizes: Record<string, number> = {};
  let font = '';
  for (const [, selector, style] of styles.matchAll(/([^{}]+)\{([^}]*)\}/g)) {
    const block = /(?:^|[\s,>])(?:p\.MsoNormal|(h[1-6]))\s*(?:,|$)/.exec(selector!);
    if (!block) continue;
    const size = toSize(/(?:^|[\s;])font-size:\s*([^;]+)/.exec(style!)?.[1] ?? '');
    if (size) sizes[block[1] ?? 'p'] = size;
    if (!block[1]) font = namesOf(/(?:^|[\s;])font-family:\s*([^;]+)/.exec(style!)?.[1] ?? '')[0]!;
  }
  return { sizes, font };
}

/** The size and the font a writer chose, as nib0 itself writes them. */
export function readTextLooks(texts: Iterable<HTMLElement>, defaults: Defaults): void {
  for (const text of texts) {
    const block = text.closest('h1, h2, h3, h4, h5, h6')?.localName ?? 'p';
    const size = toSize(text.style.fontSize);
    if (isFontSize(size) && size !== OWN_SIZES[block] && size !== defaults.sizes[block]) {
      wrapContent(text, 'span').dataset['size'] = String(size);
    }
    const names = namesOf(text.style.fontFamily);
    const font = KNOWN[names[0]!] ?? SAME_KIND[names.at(-1)!];
    if (font && names[0] !== defaults.font) wrapContent(text, 'span').dataset['font'] = font;
  }
}

export function wrapContent(element: HTMLElement, name: string): HTMLElement {
  const inside = element.ownerDocument.createElement(name);
  inside.append(...element.childNodes);
  element.append(inside);
  return inside;
}
