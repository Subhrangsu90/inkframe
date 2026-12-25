import type { Alignment } from '@nib0-ui/model';
import type { Command } from 'prosemirror-state';
import { always, changeFormat, sharedByBlocks } from '../../block-state';
import { createExtension } from '../../extension';

/** Null is the left, where text is by default. */
export const setAlignment = (align: Alignment | null): Command =>
  changeFormat('align', () => align);

const alignment = sharedByBlocks((block): unknown => block.attrs['align'] ?? null);

const CHOICES = [
  { align: null, label: 'Left', key: 'l' },
  { align: 'center', label: 'Center', key: 'e' },
  { align: 'right', label: 'Right', key: 'r' },
  { align: 'justify', label: 'Justify', key: 'j' },
] as const;

export const textAlign = createExtension({
  name: 'text_align',
  // As in Google Docs, and as in Word.
  shortcuts: Object.fromEntries(
    CHOICES.flatMap(({ align, key }) =>
      [`Mod-Shift-${key}`, `Mod-${key}`].map((keys) => [keys, always(setAlignment(align))]),
    ),
  ),
  toolbar: [
    {
      name: 'align',
      label: 'Alignment',
      icon: 'M21 5H3M15 12H3M17 19H3',
      group: 'paragraph',
      options: CHOICES.map(({ align, label, key }) => ({
        name: label.toLowerCase(),
        label,
        shortcut: `Mod-Shift-${key}`,
        command: setAlignment(align),
        isActive: (state) => alignment(state) === align,
      })),
    },
  ],
});
