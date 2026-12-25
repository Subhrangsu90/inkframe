import { describe, expect, test } from 'vitest';
import { ALIGNMENTS, HEADING_LEVELS, INDENT, LINE_SPACINGS, schema } from './index';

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

  test('a hard break is a new line in plain text', () => {
    const line = [schema.text('a'), schema.node('hard_break'), schema.text('b')];
    expect(schema.node('paragraph', null, line).textContent).toBe('a\nb');
  });
});
