import { HIGHLIGHT_COLORS } from '@nib0-ui/model';
import type { EditorState } from 'prosemirror-state';
import { createExtension } from '../../extension';
import { tabKey } from '../../tab-key';
import {
  cellColorOf,
  deleteWholeTable,
  enterSelectedCells,
  insertTable,
  leaveWithArrow,
  nextCell,
  previousCell,
  setCellColor,
} from './table-commands';
import { tableCells } from './table-editing';
import { tableView } from './table-view';

export {
  addTableColumn,
  addTableRow,
  deleteTable,
  deleteTableColumns,
  deleteTableRows,
  goBesideTable,
  hasHeaderRow,
  insertTable,
  resizeTableColumns,
  selectTablePart,
  setCellColor,
  toggleHeaderRow,
  type TablePart,
} from './table-commands';

const icon =
  'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M3 15h18M12 3v18';

export const table = createExtension({
  name: 'table',
  shortcuts: {
    ArrowUp: leaveWithArrow('up'),
    ArrowDown: leaveWithArrow('down'),
    ArrowLeft: leaveWithArrow('left'),
    ArrowRight: leaveWithArrow('right'),
    Backspace: deleteWholeTable,
    'Mod-Backspace': deleteWholeTable,
    Enter: enterSelectedCells,
    'Shift-Enter': enterSelectedCells,
    'Mod-Enter': enterSelectedCells,
  },
  plugins: () => [tabKey(nextCell, previousCell), tableCells()],
  nodeViews: { table: tableView },
  toolbar: [
    { name: 'table', label: 'Table', icon, group: 'insert', command: insertTable },
    {
      name: 'cell-color',
      label: 'Cell color',
      icon: 'M19 11l-8-8-8.6 8.6a2 2 0 0 0 0 2.8l5.2 5.2c.8.8 2 .8 2.8 0L19 11zM5 2l5 5M2 13h15M22 20a2 2 0 1 1-4 0c0-1.6 1.7-2.4 2-4 .3 1.6 2 2.4 2 4z',
      group: 'insert',
      columns: 4,
      options: [null, ...HIGHLIGHT_COLORS].map((color) => ({
        name: color ?? 'none',
        label: color ? color[0].toUpperCase() + color.slice(1) : 'No color',
        swatch: color ? `var(--nib-highlight-${color})` : undefined,
        command: setCellColor(color),
        isActive: (state: EditorState) => cellColorOf(state) === color,
      })),
    },
  ],
  slashItems: [
    {
      name: 'table',
      label: 'Table',
      hint: 'Rows and columns',
      icon,
      keywords: ['grid', 'cells', 'spreadsheet'],
      // In a list or a quote there is no place for one.
      command: (state, dispatch) =>
        state.selection.$from.depth === 1 && insertTable(state, dispatch),
    },
  ],
});
