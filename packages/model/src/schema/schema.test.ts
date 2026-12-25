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
    ]);
    expect(Object.keys(schema.marks)).toEqual(['bold', 'italic', 'underline', 'strike', 'code']);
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

  test('a hard break is a new line in plain text', () => {
    const line = [schema.text('a'), schema.node('hard_break'), schema.text('b')];
    expect(schema.node('paragraph', null, line).textContent).toBe('a\nb');
  });
});
