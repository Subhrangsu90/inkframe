import { FONT_SIZES, type Font } from '@nib0-ui/model';
import type { Mark, ResolvedPos } from 'prosemirror-model';
import type { Command } from 'prosemirror-state';
import { createExtension } from '../../extension';
import {
  canHaveMark,
  eachSelectedText,
  marksAtCursor,
  setMark,
  sharedByText,
} from '../../text-style';

export const setFont = (font: Font): Command => setMark('font_family', { font });

/** In points. Sizes outside 6 to 96 become the closest one that is allowed, in half points. */
export const setFontSize = (size: number): Command =>
  setMark('font_size', { size: allowedSize(size) });

const allowedSize = (size: number) =>
  Math.min(FONT_SIZES.max, Math.max(FONT_SIZES.min, Math.round(size * 2) / 2));

const attrOf = (marks: readonly Mark[], name: string, attr: string): unknown =>
  marks.find((mark) => mark.type.name === name)?.attrs[attr];

/** What `styles/document.css` gives text that has no font or size of its own. */
const HEADING_SIZES = [20, 16, 13, 11, 10, 10];
const NORMAL_SIZE = 11;
const CODE_SIZE = 10;
const sizeOf = (marks: readonly Mark[], { parent }: ResolvedPos): number => {
  const own = attrOf(marks, 'font_size', 'size') as number | undefined;
  if (own !== undefined) return own;
  if (parent.type.spec.code) return CODE_SIZE;
  return parent.type.name === 'heading'
    ? HEADING_SIZES[(parent.attrs['level'] as number) - 1]
    : NORMAL_SIZE;
};
const fontOf = (marks: readonly Mark[], $text: ResolvedPos): Font => {
  const isCode = $text.parent.type.spec.code || marks.some((mark) => mark.type.spec.code);
  if (isCode) return 'plex-mono';
  const own = attrOf(marks, 'font_family', 'font') as Font | undefined;
  if (own !== undefined) return own;
  for (let depth = $text.depth; depth > 0; depth--) {
    if ($text.node(depth).type.name === 'blockquote') return 'plex-serif';
  }
  return 'plex-sans';
};
const currentSize = sharedByText(sizeOf);
const currentFont = sharedByText(fontOf);

/** Each piece of text changes from its own size, so a heading stays larger than its text. */
const resizeText =
  (by: number): Command =>
  (state, dispatch) => {
    if (!canHaveMark(state, 'font_size')) return false;
    const type = state.schema.marks['font_size'];
    const { tr } = state;
    let changed = false;
    const next = (marks: readonly Mark[], $text: ResolvedPos) => {
      const size = sizeOf(marks, $text);
      const resized = allowedSize(size + by);
      changed ||= resized !== size;
      return type.create({ size: resized });
    };
    if (state.selection.empty) {
      tr.addStoredMark(next(marksAtCursor(state), state.selection.$from));
    } else {
      eachSelectedText(state, (marks, $start, from, to) => {
        tr.addMark(from, to, next(marks, $start));
        // Without `dispatch`, one piece that can change is enough to know.
        return !!dispatch || !changed;
      });
    }
    if (!changed) return false;
    dispatch?.(tr.scrollIntoView());
    return true;
  };
export const makeTextSmaller = resizeText(-1);
export const makeTextLarger = resizeText(1);

const FONT_LABELS: Readonly<Record<Font, string>> = {
  'plex-sans': 'Plex Sans',
  'plex-serif': 'Plex Serif',
  'plex-mono': 'Plex Mono',
  arial: 'Arial',
  calibri: 'Calibri',
  cambria: 'Cambria',
  'courier-new': 'Courier New',
  georgia: 'Georgia',
  'times-new-roman': 'Times New Roman',
};

export const fontFamily = createExtension({
  name: 'font_family',
  toolbar: [
    {
      name: 'font',
      label: 'Font',
      group: 'font',
      options: (Object.keys(FONT_LABELS) as Font[]).map((font) => ({
        name: font,
        label: FONT_LABELS[font],
        font: `var(--nib-font-${font})`,
        command: setFont(font),
        isActive: (state) => currentFont(state) === font,
      })),
    },
  ],
});

export const fontSize = createExtension({
  name: 'font_size',
  toolbar: [
    {
      name: 'smaller',
      label: 'Smaller text',
      icon: 'M5 12h14',
      group: 'font',
      command: makeTextSmaller,
    },
    {
      name: 'size',
      label: 'Font size in points',
      group: 'font',
      choices: [8, 9, 10, 11, 12, 14, 16, 18, 20, 24, 28, 36, 48, 72, 96],
      value: currentSize,
      setValue: setFontSize,
    },
    {
      name: 'larger',
      label: 'Larger text',
      icon: 'M5 12h14M12 5v14',
      group: 'font',
      command: makeTextLarger,
    },
  ],
});
