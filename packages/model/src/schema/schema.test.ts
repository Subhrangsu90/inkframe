import { describe, expect, test } from 'vitest';
import {
  ALIGNMENTS,
  CALLOUT_KINDS,
  CODE_LANGUAGES,
  columnShares,
  HEADING_LEVELS,
  IMAGE_WIDTH,
  INDENT,
  LINE_SPACINGS,
  MAX_ALT_LENGTH,
  schema,
  toCalloutKind,
  toCodeLanguage,
  toImageId,
  toImageSource,
} from './index';

const plain = { align: null, indent: null, line_spacing: null };
/** As the browser would give it to `getAttrs`. */
const element = (textAlign = '', data: Record<string, string> = {}) =>
  ({ style: { textAlign }, getAttribute: (name: string) => data[name] ?? null }) as never;

describe('schema', () => {
  test('has only what a version with a migration has added', () => {
    expect(Object.keys(schema.nodes)).toEqual([
      'doc',
      'paragraph',
      'heading',
      'blockquote',
      'divider',
      'text',
      'hard_break',
      'list',
      'list_item',
      'code_block',
      'callout',
      'table',
      'table_row',
      'table_cell',
      'image',
      'caption',
    ]);
    expect(Object.keys(schema.marks)).toEqual([
      'link',
      'font_family',
      'font_size',
      'highlight',
      'text_color',
      'bold',
      'italic',
      'underline',
      'strike',
      'small',
      'subscript',
      'superscript',
      'code',
    ]);
  });

  test('the smallest document is one empty paragraph', () => {
    expect(schema.topNodeType.createAndFill()?.toJSON()).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph', attrs: plain }],
    });
  });

  // Two people can add any two formats at the same moment, and Yjs keeps both.
  test('every mark can be combined with every other', () => {
    const marks = Object.values(schema.marks);
    for (const mark of marks) {
      expect(marks.filter((other) => mark.excludes(other))).toEqual([mark]);
    }
  });

  test('a paragraph is written as <p> and read from <p>', () => {
    const { spec } = schema.nodes.paragraph;
    expect(spec.toDOM?.(schema.node('paragraph'))).toEqual(['p', {}, 0]);
    expect(spec.parseDOM?.[0]).toMatchObject({ tag: 'p' });
    expect(spec.parseDOM?.[0]?.getAttrs?.(element())).toEqual(plain);
  });

  test.each(HEADING_LEVELS)('a heading of level %i is written as its tag', (level) => {
    const { spec } = schema.nodes.heading;
    expect(spec.toDOM?.(schema.node('heading', { level }))).toEqual([`h${level}`, {}, 0]);
    const rule = spec.parseDOM?.find(({ tag }) => tag === `h${level}`);
    expect(rule?.getAttrs?.(element())).toEqual({ level, ...plain });
  });

  // The Yjs binding deletes a block it can't create.
  test('a heading without a level can be created', () => {
    expect(schema.node('heading').attrs).toEqual({ level: 1, ...plain });
  });

  describe.each(['paragraph', 'heading'] as const)('the format of a %s', (name) => {
    const { spec } = schema.nodes[name];
    const read = spec.parseDOM![0]!.getAttrs!;
    const written = (attrs: object) => {
      const [, html] = spec.toDOM!(schema.node(name, attrs)) as unknown as [string, object];
      return html;
    };

    test('is written as HTML and read back', () => {
      for (const align of ALIGNMENTS) {
        expect(written({ align })).toEqual({ style: `text-align: ${align}` });
        expect(read(element(align))).toMatchObject({ align });
      }
      expect(written({ indent: 72 })).toEqual({
        'data-indent': 72,
        style: 'margin-left: 72pt; --nib-indent: 2',
      });
      expect(read(element('', { 'data-indent': '72' }))).toMatchObject({ indent: 72 });
      for (const spacing of LINE_SPACINGS) {
        expect(written({ line_spacing: spacing })).toEqual({ 'data-line-spacing': spacing });
        expect(read(element('', { 'data-line-spacing': `${spacing}` }))).toMatchObject({
          line_spacing: spacing,
        });
      }
    });

    test('drops what it does not know, on the way in and on the way out', () => {
      const strange = { 'data-indent': '37', 'data-line-spacing': '3' };
      expect(read(element('left', strange))).toMatchObject(plain);
      expect(
        read(element('start', { 'data-indent': `${INDENT.max + INDENT.step}` })),
      ).toMatchObject(plain);
      const attrs = { align: 'center; color: red', indent: '36', line_spacing: 0 };
      const [, html] = spec.toDOM!({ attrs } as never) as unknown as [string, object];
      expect(html).toEqual({});
    });
  });

  test('lists are written as HTML that says what kind they are', () => {
    const { list, list_item: item } = schema.nodes;
    const items = [schema.node('list_item', null, [schema.node('paragraph')])];
    const dom = (attrs: object) => list.spec.toDOM?.(schema.node('list', attrs, items));
    expect(dom({ kind: 'bullet' })).toEqual(['ul', {}, 0]);
    expect(dom({ kind: 'task' })).toEqual(['ul', { 'data-kind': 'task' }, 0]);
    expect(dom({ kind: 'ordered' })).toEqual(['ol', {}, 0]);
    expect(dom({ kind: 'ordered', start: 3 })).toEqual(['ol', { start: 3 }, 0]);
    expect(item.spec.toDOM?.(items[0]!)).toEqual(['li', {}, 0]);
    expect(item.spec.toDOM?.(item.create({ checked: true }, items[0]!.content))).toEqual([
      'li',
      { 'data-checked': 'true' },
      0,
    ]);
  });

  // The Yjs binding deletes a block it can't create.
  test('a list and an item without attributes can be created', () => {
    const item = schema.node('list_item', null, [schema.node('paragraph')]);
    expect(item.attrs).toEqual({ checked: false });
    expect(schema.node('list', null, [item]).attrs).toEqual({ kind: 'bullet', start: 1 });
  });

  describe('a code block', () => {
    const { spec } = schema.nodes.code_block;
    const read = spec.parseDOM![0]!.getAttrs!;
    const pre = (className = '', dataset: object = {}, code?: string) =>
      ({
        className,
        dataset,
        querySelector: () => (code === undefined ? null : { className: code }),
      }) as never;
    // The Yjs binding deletes a block it can't create.
    const plainCode = { language: null, line_numbers: true, wrap: false };

    test('without attributes is plain text with line numbers', () => {
      const block = schema.node('code_block');
      expect(block.attrs).toEqual(plainCode);
      expect(spec.toDOM?.(block)).toEqual(['pre', {}, ['code', {}, 0]]);
      expect(read(pre())).toEqual(plainCode);
    });

    test.each(CODE_LANGUAGES)('$label is written as HTML and read back', ({ name }) => {
      const attrs = { language: name, line_numbers: false, wrap: true };
      const block = schema.node('code_block', attrs);
      expect(spec.toDOM?.(block)).toEqual([
        'pre',
        { 'data-line-numbers': 'false', 'data-wrap': 'true' },
        ['code', { class: `language-${name}` }, 0],
      ]);
      const data = { lineNumbers: 'false', wrap: 'true' };
      expect(read(pre('', data, `language-${name}`))).toEqual(attrs);
    });

    test('knows 15 languages, and other names for them', () => {
      expect(CODE_LANGUAGES).toHaveLength(15);
      const names = CODE_LANGUAGES.flatMap(({ name, aliases }) => [name, ...aliases]);
      expect(new Set(names).size).toBe(names.length);
      expect(['TS', ' py ', 'c++', 'yml'].map(toCodeLanguage)).toEqual([
        'typescript',
        'python',
        'cpp',
        'yaml',
      ]);
      expect(['', 'cobol', 'constructor'].map(toCodeLanguage)).toEqual([null, null, null]);
      expect(read(pre('hljs lang-js'))).toMatchObject({ language: 'javascript' });
      expect(read(pre('language-cobol'))).toMatchObject({ language: null });
    });

    test('drops what it does not know on the way out', () => {
      const attrs = { ...plainCode, language: 'x onclick=1' };
      expect(spec.toDOM?.({ attrs } as never)).toEqual(['pre', {}, ['code', {}, 0]]);
    });
  });

  describe('a callout', () => {
    const { spec } = schema.nodes.callout;
    const read = spec.parseDOM![0]!.getAttrs!;

    test('is written as HTML with its kind, and read back', () => {
      const text = [schema.node('paragraph')];
      expect(schema.node('callout', null, text).attrs).toEqual({ kind: 'info' });
      for (const kind of CALLOUT_KINDS) {
        const html = { role: 'note', 'data-callout': kind };
        expect(spec.toDOM?.(schema.node('callout', { kind }, text))).toEqual(['div', html, 0]);
        expect(read({ dataset: { callout: kind } } as never)).toEqual({ kind });
      }
      expect(read({ dataset: { callout: 'loud' } } as never)).toEqual({ kind: 'info' });
    });

    test('has the names that Markdown uses for the kinds', () => {
      const names = ['NOTE', 'Tip', 'important', 'WARNING', 'caution', 'danger'];
      expect(names.map(toCalloutKind)).toEqual([
        'info',
        'success',
        'info',
        'warning',
        'danger',
        'danger',
      ]);
      expect(['', 'loud', 'constructor'].map(toCalloutKind)).toEqual([null, null, null]);
    });
  });

  describe('a table', () => {
    const { table, table_row: row, table_cell: cell } = schema.nodes;
    const plainCell = { colspan: 1, rowspan: 1, header: null, background: null };
    const text = schema.node('paragraph');
    const tableOf = (widths: number[] | null) =>
      table.create({ widths }, row.create(null, cell.create(null, text)));
    const readCell = (localName: string, data: Record<string, string> = {}) =>
      cell.spec.parseDOM![0].getAttrs!({
        localName,
        getAttribute: (name: string) => data[name] ?? null,
      } as never);
    const readTable = (...columns: Record<string, string>[]) =>
      table.spec.parseDOM![0].getAttrs!({
        querySelectorAll: () =>
          columns.map(({ styled = '', ...data }) => ({
            style: { width: styled },
            getAttribute: (name: string) => data[name] ?? null,
          })),
      } as never);

    test('is written as HTML with the widths of its columns', () => {
      expect(table.spec.toDOM?.(tableOf(null))).toEqual(['table', ['tbody', 0]]);
      expect(table.spec.toDOM?.(tableOf([60, 40]))).toEqual([
        'table',
        ['colgroup', ['col', { style: 'width: 60%' }], ['col', { style: 'width: 40%' }]],
        ['tbody', 0],
      ]);
    });

    test('reads widths in any one unit as parts of 100', () => {
      expect(readTable({ styled: '60%' }, { styled: '40%' })).toEqual({ widths: [60, 40] });
      expect(readTable({ width: '64' }, { styled: '192px' })).toEqual({ widths: [25, 75] });
      expect(readTable({ width: '10', span: '2' })).toEqual({ widths: [50, 50] });
      const unreadable: Record<string, string>[][] = [
        [],
        [{ width: '*' }],
        [{ width: '10' }, {}],
        [{ width: '0' }],
        [{ styled: '50%' }, { styled: '100px' }],
      ];
      for (const unknown of unreadable) {
        expect(readTable(...unknown)).toEqual({ widths: null });
      }
    });

    test('a cell is written with only what is special about it, and read back', () => {
      const html = (attrs: object) => cell.spec.toDOM?.(cell.create(attrs, text));
      expect(html({})).toEqual(['td', {}, 0]);
      expect(html({ header: true, colspan: 2, rowspan: 3, background: 'teal' })).toEqual([
        'th',
        { colspan: 2, rowspan: 3, 'data-background': 'teal' },
        0,
      ]);
      expect(readCell('td')).toEqual(plainCell);
      const data = { colspan: '2', rowspan: '3', 'data-background': 'teal' };
      expect(readCell('th', data)).toEqual({
        colspan: 2,
        rowspan: 3,
        header: true,
        background: 'teal',
      });
      const wrong = { colspan: '0', rowspan: '1e9', 'data-background': 'red;x:1' };
      expect(readCell('td', wrong)).toEqual(plainCell);
    });

    test('has a share of the width for every column, whatever is stored', () => {
      expect(columnShares(null, 4)).toEqual([25, 25, 25, 25]);
      expect(columnShares([50, 25, 25], 3)).toEqual([50, 25, 25]);
      // A column more, and a column less.
      expect(columnShares([50, 50], 3)).toEqual([33.33, 33.33, 33.33]);
      expect(columnShares([50, 25, 25], 2)).toEqual([66.67, 33.33]);
    });

    test('stands only directly in the document', () => {
      const inside = Object.values(schema.nodes).filter(
        (type) => type.contentMatch.matchType(table) !== null,
      );
      expect(inside.map(({ name }) => name)).toEqual(['doc']);
    });
  });

  describe('an image', () => {
    const { image, caption } = schema.nodes;
    const id = '0190f3a1-7d1c-7b6e-8a52-3f5c9d2e4b10';
    const src = toImageSource(id);
    const nothing = { alt: null, width: null, pixel_width: null, pixel_height: null };
    const element = (data: Record<string, string>) => ({
      getAttribute: (name: string) => data[name] ?? null,
    });
    const [readFigure, readImage] = image.spec.parseDOM!.map(({ getAttrs }) => getAttrs!);

    test('stores the id of the file, never an address', () => {
      expect(src).toBe(`nib-image:${id}`);
      expect(toImageId(src)).toBe(id);
      for (const other of ['https://example.com/a.png', 'nib-image:', `${src}/..`, 7, null]) {
        expect(toImageId(other)).toBeNull();
        expect(() => image.create({ src: other }).check()).toThrow();
      }
      expect(() => image.create()).toThrow();
    });

    test('is written as HTML, and read back', () => {
      expect(image.spec.toDOM?.(image.create({ src }))).toEqual([
        'figure',
        ['img', { src, alt: '' }],
        ['div', 0],
      ]);
      const attrs = { src, alt: 'A "cat"', width: 40.5, pixel_width: 800, pixel_height: 600 };
      const html = {
        src,
        alt: 'A "cat"',
        'data-width': 40.5,
        style: 'width: 40.5%',
        width: 800,
        height: 600,
      };
      expect(image.spec.toDOM?.(image.create(attrs))).toEqual([
        'figure',
        ['img', html],
        ['div', 0],
      ]);
      const data = { src, alt: 'A "cat"', 'data-width': '40.5', width: '800', height: '600' };
      expect(readImage(element(data) as never)).toEqual(attrs);
      expect(readImage(element({ src }) as never)).toEqual({ src, ...nothing });
    });

    test('is not read from other pages', () => {
      const other = element({ src: 'https://example.com/a.png' });
      expect(readImage(other as never)).toBe(false);
      const figure = (inside: Record<string, unknown>) =>
        readFigure({ querySelector: (name: string) => inside[name] ?? null } as never);
      expect(figure({ ':scope > img': other, ':scope > div': {} })).toBe(false);
      expect(figure({ ':scope > img': element({ src }) })).toBe(false);
      expect(figure({ ':scope > img': element({ src }), ':scope > div': {} })).toEqual({
        src,
        ...nothing,
      });
    });

    test('ignores sizes it can not have, and refuses them in a document', () => {
      const wrong = { 'data-width': '500', width: '1e9', height: '-1' };
      expect(readImage(element({ src, ...wrong }) as never)).toEqual({ src, ...nothing });
      const long = 'a'.repeat(MAX_ALT_LENGTH + 1);
      expect(readImage(element({ src, alt: long }) as never)).toMatchObject({
        alt: long.slice(1),
      });
      const refused = [
        { width: 5 },
        { width: 101 },
        { width: '50' },
        { pixel_width: 0 },
        { pixel_height: 1.5 },
        { alt: long },
      ];
      for (const attrs of refused) {
        expect(() => image.create({ src, ...attrs }).check()).toThrow();
      }
      expect(() => image.create({ src, width: IMAGE_WIDTH.min }).check()).not.toThrow();
    });

    test('can have a caption with formats, and more than one', () => {
      const text = caption.create(null, schema.text('A cat', [schema.mark('italic')]));
      for (const captions of [[], [text], [text, text]]) {
        expect(() => image.create({ src }, captions).check()).not.toThrow();
      }
      expect(() => image.create({ src }, schema.node('paragraph')).check()).toThrow();
    });
  });

  test('a hard break is a new line in plain text', () => {
    const line = [schema.text('a'), schema.node('hard_break'), schema.text('b')];
    expect(schema.node('paragraph', null, line).textContent).toBe('a\nb');
  });
});
