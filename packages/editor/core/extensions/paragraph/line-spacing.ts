import { LINE_SPACINGS, type LineSpacing } from '@nib0-ui/model';
import type { Command } from 'prosemirror-state';
import { changeFormat, sharedByBlocks } from '../../block-state';
import { createExtension } from '../../extension';

export const setLineSpacing = (spacing: LineSpacing): Command =>
  changeFormat('line_spacing', () => spacing);

/** Normal text has 1.15. Each heading has its own, until one is chosen. */
const lineSpacing = sharedByBlocks(
  (block): unknown =>
    block.attrs['line_spacing'] ?? (block.type.name === 'paragraph' ? 1.15 : null),
);

const LABELS: Partial<Record<LineSpacing, string>> = { 1: 'Single', 2: 'Double' };

export const lineSpacings = createExtension({
  name: 'line_spacing',
  toolbar: [
    {
      name: 'line-spacing',
      label: 'Line spacing',
      icon: 'M12 5h9M12 12h9M12 19h9M5 5v14M2 8l3-3 3 3M2 16l3 3 3-3',
      group: 'paragraph',
      options: LINE_SPACINGS.map((spacing) => ({
        name: `${spacing}`,
        label: LABELS[spacing] ?? `${spacing}`,
        command: setLineSpacing(spacing),
        isActive: (state) => lineSpacing(state) === spacing,
      })),
    },
  ],
});
