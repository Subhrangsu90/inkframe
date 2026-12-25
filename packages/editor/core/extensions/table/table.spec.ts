import {
  addTableColumn,
  addTableRow,
  createSetup,
  DEFAULT_EXTENSIONS,
  deleteTable,
  deleteTableColumns,
  deleteTableRows,
  goBesideTable,
  hasHeaderRow,
  insertDivider,
  insertTable,
  resizeTableColumns,
  selectTablePart,
  setAlignment,
  setCellColor,
  setHeading,
  toggleBlockquote,
  toggleCallout,
  toggleCodeBlock,
  toggleHeaderRow,
  toggleList,
} from '@nib0-ui/editor/core';
import { validateDocument } from '@nib0-ui/model';
import { DOMParser, DOMSerializer, type Node } from 'prosemirror-model';
import { AllSelection, EditorState, TextSelection, type Command } from 'prosemirror-state';
import { CellSelection, TableMap } from 'prosemirror-tables';
import { EditorView } from 'prosemirror-view';
import { moveBorder } from './table-view';

const setup = createSetup(DEFAULT_EXTENSIONS);
const { schema } = setup;

type Cell = string | [text: string, attrs: object];
const makeTable = (rows: Cell[][], widths: number[] | null = null) =>
  schema.node(
    'table',
    { widths },
    rows.map((cells) =>
      schema.node(
        'table_row',
        null,
        cells.map((cell) => {
          const [text, attrs] = typeof cell === 'string' ? [cell, null] : cell;
          return schema.node('table_cell', attrs, [
            schema.node('paragraph', null, text ? [schema.text(text)] : []),
          ]);
        }),
      ),
    ),
  );
const paragraph = (text = '') =>
  schema.node('paragraph', null, text ? [schema.text(text)] : undefined);

describe('tables', () => {
  // The simulated browser has no layout.
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;
  });
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  function open(...blocks: Node[]) {
    const place = document.body.appendChild(document.createElement('div'));
    let editable = true;
    const view = new EditorView(place, {
      state: EditorState.create({
        doc: schema.node('doc', null, blocks),
        plugins: [...setup.plugins],
      }),
      editable: () => editable,
    });
    cleanups.push(() => (view.destroy(), place.remove()));
    /** The start of a text, or of the cell that holds it. */
    const find = (text: string, name = 'text') => {
      let found = -1;
      view.state.doc.descendants((node, pos) => {
        if (node.type.name === name && node.textContent === text) found = pos;
      });
      if (found < 0) throw new Error(`No ${name} "${text}".`);
      return found;
    };
    const cell = (text: string) => find(text, 'table_cell');
    const run = (command: Command) => {
      const applies = command(view.state);
      expect(command(view.state, view.dispatch, view)).toBe(applies);
      view.state.doc.check();
      expect(validateDocument(view.state.doc.toJSON()).ok).toBe(true);
      return applies;
    };
    return {
      view,
      cell,
      run,
      doc: () => view.state.doc,
      readOnly: () => {
        editable = false;
        view.setProps({});
      },
      cursor: (text: string, offset = 0) => {
        const pos = find(text) + offset;
        view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos)));
      },
      cells: (from: string, to = from) =>
        view.dispatch(
          view.state.tr.setSelection(CellSelection.create(view.state.doc, cell(from), cell(to))),
        ),
      type: (text: string) => view.dispatch(view.state.tr.insertText(text)),
      press: (key: string, init: KeyboardEventInit = {}) => {
        const event = new KeyboardEvent('keydown', { key, cancelable: true, ...init });
        return view.someProp('handleKeyDown', (handle) => handle(view, event)) ?? false;
      },
      /** The text of each cell. */
      texts: () => {
        const tables: string[][][] = [];
        view.state.doc.forEach((node) => {
          if (node.type.name === 'table') {
            tables.push(
              node.children.map((row) => row.children.map(({ textContent }) => textContent)),
            );
          }
        });
        return tables.length === 1 ? tables[0] : tables;
      },
      attrs: (name: string) =>
        view.state.doc.firstChild!.children.map((row) => row.children.map((c) => c.attrs[name])),
    };
  }
  const abc = () => [
    ['a', 'b', 'c'],
    ['d', 'e', 'f'],
  ];
  const H = { header: true };

  describe('inserting', () => {
    it('puts a table with a header row in the place of an empty paragraph', () => {
      const editor = open(paragraph());
      expect(editor.run(insertTable)).toBe(true);
      const cells = ['', '', ''];
      expect(editor.texts()).toEqual([cells, cells, cells]);
      expect(hasHeaderRow(editor.view.state)).toBe(true);
      expect(editor.attrs('header')[1]).toEqual([null, null, null]);
      // There is a place to go on below it, and the cursor is in the first cell.
      expect(editor.doc().lastChild!.type.name).toBe('paragraph');
      editor.type('x');
      expect(editor.doc().firstChild!.firstChild!.firstChild!.textContent).toBe('x');
    });

    it('goes below a block with text, and above it from its start', () => {
      const kinds = ({ doc }: ReturnType<typeof open>) => doc().children.map((n) => n.type.name);
      const below = open(paragraph('text'), paragraph('more'));
      below.cursor('text', 2);
      below.run(insertTable);
      expect(kinds(below)).toEqual(['paragraph', 'table', 'paragraph']);
      const above = open(paragraph('text'));
      above.cursor('text');
      above.run(insertTable);
      expect(kinds(above)).toEqual(['table', 'paragraph']);
    });

    it('goes below a whole quote or list, and never into a table', () => {
      const quote = open(schema.node('blockquote', null, [paragraph('text')]));
      quote.cursor('text');
      quote.run(insertTable);
      expect(quote.doc().children.map((n) => n.type.name)).toEqual([
        'blockquote',
        'table',
        'paragraph',
      ]);
      const table = open(makeTable(abc()));
      table.cursor('a');
      expect(table.run(insertTable)).toBe(false);
      table.cells('a', 'e');
      expect(table.run(insertTable)).toBe(false);
    });
  });

  describe('rows and columns', () => {
    it('are added beside the cursor, which goes to the new cell', () => {
      const editor = open(makeTable(abc()));
      editor.cursor('e');
      editor.run(addTableRow('above'));
      editor.type('1');
      editor.cursor('e');
      editor.run(addTableRow('below'));
      editor.type('2');
      editor.cursor('e');
      editor.run(addTableColumn('left'));
      editor.type('3');
      editor.cursor('e');
      editor.run(addTableColumn('right'));
      editor.type('4');
      expect(editor.texts()).toEqual([
        ['a', '', 'b', '', 'c'],
        ['', '', '1', '', ''],
        ['d', '3', 'e', '4', 'f'],
        ['', '', '2', '', ''],
      ]);
    });

    it('look like the ones beside them, and only the first row is a header', () => {
      const editor = open(
        makeTable([
          [
            ['a', { ...H, background: 'red' }],
            ['b', H],
          ],
          ['c', ['d', { background: 'blue' }]],
        ]),
      );
      editor.cursor('d');
      editor.run(setAlignment('right'));
      editor.run(addTableRow('below'));
      editor.run(addTableColumn('right'));
      expect(editor.attrs('background')).toEqual([
        ['red', null, null],
        [null, 'blue', 'blue'],
        [null, 'blue', 'blue'],
      ]);
      expect(editor.attrs('header')).toEqual([
        [true, true, true],
        [null, null, null],
        [null, null, null],
      ]);
      expect(editor.doc().firstChild!.child(2).child(2).firstChild!.attrs['align']).toBe('right');
      editor.cursor('a');
      expect(editor.run(addTableRow('above'))).toBe(false);
      editor.run(addTableRow('below'));
      expect(editor.attrs('background')[1]).toEqual([null, null, null]);
      expect(editor.attrs('header')[1]).toEqual([null, null, null]);
    });

    it('are deleted where cells are selected, and with the last one the table', () => {
      const editor = open(makeTable([...abc(), ['g', 'h', 'i']], [50, 25, 25]), paragraph('after'));
      editor.cells('b', 'c');
      editor.run(deleteTableColumns);
      expect(editor.texts()).toEqual([['a'], ['d'], ['g']]);
      expect(editor.doc().firstChild!.attrs['widths']).toEqual([100]);
      editor.cells('a', 'd');
      editor.run(deleteTableRows);
      expect(editor.texts()).toEqual([['g']]);
      editor.type('x');
      expect(editor.texts()).toEqual([['xg']]);
      editor.run(deleteTableRows);
      expect(editor.doc().toJSON().content).toHaveLength(1);
      editor.type('x');
      expect(editor.doc().textContent).toBe('xafter');
    });

    it('a deleted table that was the whole document leaves an empty paragraph', () => {
      for (const command of [deleteTable, deleteTableColumns, deleteTableRows]) {
        const editor = open(makeTable([['a']]));
        editor.cursor('a');
        editor.run(command);
        expect(editor.doc().eq(schema.node('doc', null, [paragraph()]))).toBe(true);
      }
    });

    it('cells that cover several rows or columns grow and shrink with them', () => {
      const editor = open(makeTable([[['a', { colspan: 2 }]], ['b', 'c']]));
      editor.cursor('c');
      editor.run(addTableColumn('left'));
      expect(editor.texts()).toEqual([['a'], ['b', '', 'c']]);
      expect(editor.attrs('colspan')[0]).toEqual([3]);
      editor.run(deleteTableColumns);
      expect(editor.attrs('colspan')[0]).toEqual([2]);
      const tall = open(makeTable([[['a', { rowspan: 2 }], 'b'], ['c']]));
      tall.cursor('b');
      tall.run(addTableRow('below'));
      expect(tall.texts()).toEqual([['a', 'b'], [''], ['c']]);
      expect(tall.attrs('rowspan')[0]).toEqual([3, 1]);
    });

    it('the header row is switched on and off', () => {
      const editor = open(makeTable(abc()));
      editor.cursor('e');
      editor.run(toggleHeaderRow);
      expect(editor.attrs('header')).toEqual([
        [true, true, true],
        [null, null, null],
      ]);
      expect(editor.view.dom.querySelectorAll('th')).toHaveLength(3);
      editor.run(toggleHeaderRow);
      expect(hasHeaderRow(editor.view.state)).toBe(false);
    });
  });

  describe('selecting', () => {
    it('a whole row, column or table, and keeps several that are selected', () => {
      const editor = open(makeTable([...abc(), ['g', 'h', 'i']]));
      const count = () => editor.view.dom.querySelectorAll('.selectedCell').length;
      editor.run(selectTablePart('row', editor.cell('e')));
      expect(count()).toBe(3);
      editor.run(selectTablePart('column', editor.cell('e')));
      expect(count()).toBe(3);
      editor.cells('a', 'h');
      expect(count()).toBe(6);
      editor.run(selectTablePart('column', editor.cell('e')));
      expect(count()).toBe(6);
      editor.run(selectTablePart('column', editor.cell('f')));
      expect(count()).toBe(3);
      editor.run(selectTablePart('table', editor.cell('e')));
      expect(count()).toBe(9);
      editor.run(selectTablePart('row', editor.cell('e')));
      expect(count()).toBe(3);
    });

    it('formats reach every selected cell', () => {
      const editor = open(makeTable(abc()));
      editor.cells('a', 'e');
      editor.run(setHeading(2));
      editor.run(setAlignment('center'));
      editor.run(setCellColor('teal'));
      const blocks = editor
        .doc()
        .firstChild!.children.flatMap((row) =>
          row.children.map((c) => [c.firstChild!.type.name, c.firstChild!.attrs['align']]),
        );
      const [changed, same] = [
        ['heading', 'center'],
        ['paragraph', null],
      ];
      expect(blocks).toEqual([changed, changed, same, changed, changed, same]);
      expect(editor.attrs('background')).toEqual([
        ['teal', 'teal', null],
        ['teal', 'teal', null],
      ]);
      editor.run(setCellColor(null));
      expect(
        editor
          .attrs('background')
          .flat()
          .every((color) => color === null),
      ).toBe(true);
    });

    it.each([
      ['list', toggleList('bullet')],
      ['blockquote', toggleBlockquote],
      ['callout', toggleCallout],
      ['code_block', toggleCodeBlock],
    ])('a %s is made in each selected cell, and taken away again', (name, toggle) => {
      const editor = open(makeTable(abc()));
      const kinds = () =>
        editor
          .doc()
          .firstChild!.children.map((row) => row.children.map((c) => c.firstChild!.type.name));
      editor.cursor('b');
      editor.run(toggle);
      editor.cells('a', 'e');
      editor.run(toggle);
      const all = [
        [name, name, 'paragraph'],
        [name, name, 'paragraph'],
      ];
      expect(kinds()).toEqual(all);
      expect(editor.texts()).toEqual(abc());
      expect(editor.view.dom.querySelectorAll('.selectedCell')).toHaveLength(4);
      editor.run(toggle);
      expect(
        kinds()
          .flat()
          .every((kind) => kind === 'paragraph'),
      ).toBe(true);
    });

    it('a divider does not take the place of selected cells', () => {
      const editor = open(makeTable(abc()));
      editor.cells('a', 'e');
      expect(editor.run(insertDivider)).toBe(false);
    });

    it('a selection over a table and text makes no quote, and a list only of the text', () => {
      const editor = open(paragraph('one'), makeTable([['a']]), paragraph('two'));
      const { view } = editor;
      view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
      expect(editor.run(toggleBlockquote)).toBe(false);
      expect(editor.run(toggleCallout)).toBe(false);
      expect(editor.run(toggleCodeBlock)).toBe(false);
      expect(editor.run(toggleList('bullet'))).toBe(true);
      expect(editor.doc().children.map((n) => n.type.name)).toEqual(['list', 'table', 'list']);
    });
  });

  describe('keys', () => {
    it('Tab selects the next cell, adds a row after the last one, and Shift+Tab goes back', () => {
      const editor = open(makeTable(abc()));
      editor.cursor('c');
      expect(editor.press('Tab')).toBe(true);
      editor.type('x');
      expect(editor.texts()).toEqual([
        ['a', 'b', 'c'],
        ['x', 'e', 'f'],
      ]);
      editor.press('Tab', { shiftKey: true });
      editor.type('y');
      editor.cursor('f');
      editor.press('Tab');
      editor.type('z');
      expect(editor.texts()).toEqual([
        ['a', 'b', 'y'],
        ['x', 'e', 'f'],
        ['z', '', ''],
      ]);
      editor.cursor('a');
      expect(editor.press('Tab', { shiftKey: true })).toBe(true);
      expect(editor.texts()).toHaveLength(3);
    });

    it('a list and code in a cell use Tab themselves', () => {
      const editor = open(makeTable(abc()));
      editor.cursor('a');
      editor.run(toggleList('bullet'));
      editor.press('Tab');
      editor.type('1');
      editor.cursor('b');
      editor.run(toggleCodeBlock);
      editor.press('Tab');
      expect(editor.texts()).toEqual([
        ['1a', '  b', 'c'],
        ['d', 'e', 'f'],
      ]);
    });

    it('Esc and then Tab leaves the table', () => {
      const editor = open(makeTable(abc()));
      editor.cursor('a');
      editor.press('Escape');
      expect(editor.press('Tab')).toBe(false);
      expect(editor.press('Tab')).toBe(true);
    });

    it('Backspace and Delete empty selected cells. Backspace deletes a whole table', () => {
      const editor = open(makeTable(abc()));
      editor.cells('a', 'e');
      editor.press('Backspace');
      expect(editor.texts()).toEqual([
        ['', '', 'c'],
        ['', '', 'f'],
      ]);
      editor.run(selectTablePart('table', editor.cell('c')));
      editor.press('Delete');
      expect(editor.texts()).toHaveLength(2);
      editor.press('Backspace');
      expect(editor.doc().firstChild!.type.name).toBe('paragraph');
    });

    it('Backspace right after a table selects it first, and joins nothing', () => {
      const editor = open(makeTable(abc()), paragraph('after'));
      editor.cursor('after');
      editor.press('Backspace');
      expect(editor.view.state.selection).toBeInstanceOf(CellSelection);
      expect(editor.texts()).toEqual(abc());
      expect(editor.doc().lastChild!.textContent).toBe('after');
    });

    it('Enter with selected cells changes nothing', () => {
      const editor = open(makeTable(abc()));
      for (const init of [{}, { shiftKey: true }, { ctrlKey: true }]) {
        editor.cells('a', 'e');
        expect(editor.press('Enter', init)).toBe(true);
        expect(editor.texts()).toEqual(abc());
      }
      editor.type('x');
      expect(editor.texts()).toEqual([
        ['a', 'b', 'c'],
        ['d', 'ex', 'f'],
      ]);
    });

    it('typing replaces what the selected cells hold', () => {
      const editor = open(makeTable(abc()));
      editor.cells('a', 'e');
      editor.type('x');
      expect(editor.texts()).toEqual([
        ['', '', 'c'],
        ['', 'x', 'f'],
      ]);
    });

    it('an arrow key at the edge of the document makes a paragraph beside the table', () => {
      const editor = open(makeTable(abc()));
      editor.view.endOfTextblock = () => true;
      editor.cursor('b');
      expect(editor.press('ArrowDown')).toBe(true);
      expect(editor.doc().childCount).toBe(1);
      editor.cursor('d', 1);
      editor.press('ArrowDown');
      editor.type('below');
      editor.cursor('b');
      editor.press('ArrowUp');
      editor.type('above');
      expect(editor.doc().children.map(({ textContent }) => textContent)).toEqual([
        'above',
        'abcdef',
        'below',
      ]);
    });

    it('goes to an empty paragraph beside the table, and makes only one', () => {
      const editor = open(makeTable(abc()));
      for (const side of ['above', 'below', 'above', 'below'] as const) {
        editor.cursor('a');
        editor.run(goBesideTable(side));
      }
      expect(editor.doc().childCount).toBe(3);
    });
  });

  describe('widths', () => {
    const widths = ({ doc }: ReturnType<typeof open>) => doc().firstChild!.attrs['widths'];

    it('stay in proportion when a column is added', () => {
      const editor = open(makeTable(abc(), [50, 25, 25]));
      editor.cursor('c');
      editor.run(addTableColumn('right'));
      expect(widths(editor)).toEqual([40, 20, 20, 20]);
      const plain = open(makeTable(abc()));
      plain.cursor('c');
      plain.run(addTableColumn('right'));
      expect(widths(plain)).toBe(null);
    });

    it('a column gets wider and narrower in steps, down to a limit', () => {
      const editor = open(makeTable([['a', 'b', 'c']], [50, 40, 10]));
      editor.cursor('a');
      editor.run(resizeTableColumns(1));
      expect(widths(editor)).toEqual([55, 36, 9]);
      editor.cursor('c');
      expect(editor.run(resizeTableColumns(-1))).toBe(false);
      const one = open(makeTable([['a']]));
      one.cursor('a');
      expect(one.run(resizeTableColumns(1))).toBe(false);
    });

    it('a border moves between two columns only', () => {
      expect(moveBorder([50, 25, 25], 0, 10, 5)).toEqual([60, 15, 25]);
      expect(moveBorder([50, 25, 25], 1, -100, 5)).toEqual([50, 5, 45]);
      expect(moveBorder([50, 25, 25], 0, 100, 5)).toEqual([70, 5, 25]);
      // Already narrower than the limit: it can't get narrower still.
      expect(moveBorder([2, 98], 0, -1, 5)).toEqual([2, 98]);
    });

    describe('dragging a border', () => {
      const start = (isReader = false) => {
        const editor = open(makeTable(abc(), [40, 30, 30]));
        if (isReader) editor.readOnly();
        const { dom } = editor.view;
        const grip = dom.querySelector<HTMLElement>('.nib-table-grips > div')!;
        grip.setPointerCapture = () => undefined;
        dom.querySelector('table')!.getBoundingClientRect = () => new DOMRect(0, 0, 1000, 100);
        const point = (type: string, clientX: number) =>
          grip.dispatchEvent(new MouseEvent(type, { clientX, bubbles: true, cancelable: true }));
        const drawn = () => [...dom.querySelectorAll('col')].map((col) => col.style.width);
        point('pointerdown', 400);
        point('pointermove', 450);
        return {
          editor,
          grip,
          point,
          drawn,
          widths: () => editor.doc().firstChild!.attrs['widths'],
        };
      };

      it('changes the document once, when it is let go', () => {
        const { grip, point, drawn, widths } = start();
        expect(grip.className).toBe('is-dragged');
        expect(drawn()).toEqual(['45%', '25%', '30%']);
        expect(widths()).toEqual([40, 30, 30]);
        point('pointermove', 500);
        point('pointerup', 500);
        expect(widths()).toEqual([50, 20, 30]);
        expect(grip.className).toBe('');
        point('pointermove', 700);
        expect(drawn()).toEqual(['50%', '20%', '30%']);
      });

      it('goes back with Esc', () => {
        const { point, drawn, widths } = start();
        const event = new KeyboardEvent('keydown', { key: 'Escape', cancelable: true });
        document.dispatchEvent(event);
        expect(event.defaultPrevented).toBe(true);
        expect(drawn()).toEqual(['40%', '30%', '30%']);
        point('pointerup', 500);
        expect(widths()).toEqual([40, 30, 30]);
      });

      it('stops when someone else changes the widths', () => {
        const { editor, point, drawn, widths } = start();
        editor.view.dispatch(editor.view.state.tr.setNodeAttribute(0, 'widths', [20, 40, 40]));
        point('pointerup', 500);
        expect(widths()).toEqual([20, 40, 40]);
        expect(drawn()).toEqual(['20%', '40%', '40%']);
      });

      it('does nothing for a reader', () => {
        expect(start(true).drawn()).toEqual(['40%', '30%', '30%']);
      });
    });

    it('are drawn, also when there is one too few', () => {
      const editor = open(makeTable(abc(), [50, 50]));
      const drawn = [...editor.view.dom.querySelectorAll('col')].map((col) => col.style.width);
      expect(drawn).toEqual(['33.33%', '33.33%', '33.33%']);
    });
  });

  describe('uneven rows', () => {
    const uneven = () =>
      makeTable([
        [
          ['a', H],
          ['b', H],
        ],
        ['c'],
        ['d', 'e', 'f'],
      ]);

    it('are drawn as they are, and typing leaves them so', () => {
      const editor = open(uneven());
      editor.cursor('c');
      editor.type('x');
      expect(editor.texts()).toEqual([['a', 'b'], ['xc'], ['d', 'e', 'f']]);
    });

    it('cells that overlap or are too tall are made smaller', () => {
      const editor = open(
        makeTable([['a', ['b', { rowspan: 9 }]], [['c', { colspan: 2, rowspan: 2 }]], ['d', 'e']]),
      );
      editor.cursor('a');
      editor.run(addTableRow('below'));
      const { map, width, height, problems } = TableMap.get(editor.doc().firstChild!);
      expect(problems).toBe(null);
      expect(map).toHaveLength(width * height);
      expect(editor.doc().textContent).toBe('abcde');
    });

    it('a command for the table evens them out first', () => {
      const editor = open(uneven());
      editor.cursor('c');
      editor.run(addTableRow('below'));
      expect(editor.texts()).toEqual([
        ['a', 'b', ''],
        ['c', '', ''],
        ['', '', ''],
        ['d', 'e', 'f'],
      ]);
      expect(editor.attrs('header')[0]).toEqual([true, true, true]);
    });

    it('selecting cells evens them out, but not for a reader', () => {
      const editor = open(uneven());
      editor.cells('a', 'f');
      expect(editor.texts().map((row) => row.length)).toEqual([3, 3, 3]);
      expect(editor.view.state.selection).toBeInstanceOf(CellSelection);
      const reader = open(uneven());
      reader.readOnly();
      reader.cells('a', 'f');
      expect(reader.texts().map((row) => row.length)).toEqual([2, 1, 3]);
      expect(reader.view.state.selection).toBeInstanceOf(TextSelection);
    });

    it('a change from someone else repairs nothing', () => {
      const editor = open(makeTable(abc()));
      const { view } = editor;
      const pos = editor.cell('f');
      view.dispatch(view.state.tr.delete(pos, pos + 5).setMeta('addToHistory', false));
      expect(editor.texts()).toEqual([
        ['a', 'b', 'c'],
        ['d', 'e'],
      ]);
      // An own change that leaves out a cell does.
      const own = open(makeTable(abc()));
      own.view.dispatch(own.view.state.tr.delete(own.cell('f'), own.cell('f') + 5));
      expect(own.texts()).toEqual([
        ['a', 'b', 'c'],
        ['d', 'e', ''],
      ]);
    });
  });

  describe('copying and pasting', () => {
    const read = (html: string) => {
      const place = document.createElement('div');
      place.innerHTML = html;
      return DOMParser.fromSchema(schema).parse(place);
    };
    const paste = ({ view }: ReturnType<typeof open>, html: string) => {
      view.pasteHTML(html);
      view.state.doc.check();
      expect(validateDocument(view.state.doc.toJSON()).ok).toBe(true);
    };

    it('writes HTML that it reads back', () => {
      const doc = schema.node('doc', null, [
        makeTable(
          [
            [
              ['a', H],
              ['b', { ...H, colspan: 2 }],
            ],
            ['c', ['d', { background: 'pink' }], 'e'],
          ],
          [50, 25, 25],
        ),
      ]);
      const place = document.createElement('div');
      place.append(DOMSerializer.fromSchema(schema).serializeFragment(doc.content));
      expect(read(place.innerHTML).toJSON()).toEqual(doc.toJSON());
    });

    it('reads tables of other programs', () => {
      const excel = read(
        '<table border=0 width=192><colgroup><col width=64><col width=128></colgroup>' +
          '<tr><td height=20>Item</td><td align=right>12</td></tr><tr><td></td><td>7</td></tr></table>',
      );
      expect(excel.firstChild!.attrs['widths']).toEqual([33.33, 66.67]);
      expect(excel.firstChild!.childCount).toBe(2);
      const page = read(
        '<table><caption>Title</caption><thead><tr><th>A</th></tr></thead><tbody><tr><td>b</td></tr></tbody></table>',
      );
      expect(page.textContent).toBe('TitleAb');
      page.check();
    });

    it('a table in a table loses no text', () => {
      const doc = read(
        '<table><tr><td>a<table><tr><td>b</td></tr></table>c</td><td>d</td></tr><tr><td>e</td></tr></table>',
      );
      doc.check();
      expect(doc.textContent).toBe('abcde');
    });

    it('cells take the place of cells, and make room for more', () => {
      const editor = open(
        makeTable(
          [
            [
              ['a', H],
              ['b', H],
            ],
            ['c', 'd'],
          ],
          [60, 40],
        ),
      );
      editor.cursor('d');
      paste(editor, '<table><tr><th>1</th><th>2</th></tr><tr><td>3</td><td>4</td></tr></table>');
      expect(editor.texts()).toEqual([
        ['a', 'b', ''],
        ['c', '1', '2'],
        ['', '3', '4'],
      ]);
      expect(editor.attrs('header')[1]).toEqual([null, null, null]);
      editor.cursor('a');
      paste(editor, '<table><tr><td>5</td><td>6</td></tr></table>');
      expect(editor.texts()[0]).toEqual(['5', '6', '']);
      expect(editor.attrs('header')[0]).toEqual([true, true, true]);
    });

    it('text goes into every selected cell, and a table with text around it stays outside', () => {
      const editor = open(makeTable(abc()));
      editor.cells('a', 'd');
      paste(editor, '<p>x</p>');
      expect(editor.texts()).toEqual([
        ['x', 'b', 'c'],
        ['x', 'e', 'f'],
      ]);
      editor.cursor('e');
      paste(editor, '<p>one</p><table><tr><td>two</td></tr></table><p>three</p>');
      for (const word of ['one', 'two', 'three', 'f']) {
        expect(editor.doc().textContent).toContain(word);
      }
    });

    it('a table that is pasted into a list or a quote loses no text', () => {
      for (const name of ['blockquote', 'callout']) {
        const editor = open(schema.node(name, null, [paragraph('text')]));
        editor.cursor('text', 2);
        paste(editor, '<table><tr><td>one</td><td>two</td></tr></table>');
        expect(editor.doc().textContent).toContain('one');
        expect(editor.doc().textContent).toContain('two');
      }
    });
  });

  it('random keys and commands always leave a valid table with even rows', () => {
    const commands: Command[] = [
      addTableRow('above'),
      addTableRow('below'),
      addTableColumn('left'),
      addTableColumn('right'),
      deleteTableRows,
      deleteTableColumns,
      toggleHeaderRow,
      setCellColor('red'),
      resizeTableColumns(1),
      insertTable,
      goBesideTable('above'),
      toggleList('task'),
      toggleBlockquote,
      toggleCodeBlock,
      insertDivider,
    ];
    let seed = 7;
    const random = (below: number) => (seed = (seed * 48271) % 2147483647) % below;
    const editor = open(paragraph('one'), makeTable(abc()), paragraph('two'));
    const { view } = editor;
    view.endOfTextblock = () => random(2) === 0;
    const keys = ['Backspace', 'Delete', 'Enter', 'Tab', 'ArrowDown', 'ArrowUp'];
    for (let round = 0; round < 400; round++) {
      const { doc } = view.state;
      const [from, to] = [random(doc.content.size), random(doc.content.size)].map((pos) =>
        doc.resolve(pos),
      );
      view.dispatch(view.state.tr.setSelection(TextSelection.between(from, random(2) ? from : to)));
      const kind = random(9);
      if (kind < 3) editor.press(keys[random(keys.length)]);
      else if (kind < 5) editor.type('x');
      else editor.run(commands[random(commands.length)]);
      view.state.doc.check();
      view.state.doc.forEach((node) => {
        if (node.type.name !== 'table') return;
        const [first, ...others] = node.children.map((row) => row.childCount);
        expect(others.every((count) => count === first)).toBe(true);
      });
    }
  });
});
