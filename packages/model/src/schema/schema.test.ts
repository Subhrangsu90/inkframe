import { describe, expect, test } from 'vitest';
import { HEADING_LEVELS, schema } from './index';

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
      content: [{ type: 'paragraph' }],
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
    expect(spec.toDOM?.(schema.node('paragraph'))).toEqual(['p', 0]);
    expect(spec.parseDOM).toEqual([{ tag: 'p' }]);
  });

  test.each(HEADING_LEVELS)('a heading of level %i is written as its tag', (level) => {
    const { spec } = schema.nodes.heading;
    expect(spec.toDOM?.(schema.node('heading', { level }))).toEqual([`h${level}`, 0]);
    expect(spec.parseDOM).toContainEqual({ tag: `h${level}`, attrs: { level } });
  });

  // The Yjs binding deletes a block it can't create.
  test('a heading without a level can be created', () => {
    expect(schema.node('heading').attrs).toEqual({ level: 1 });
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
