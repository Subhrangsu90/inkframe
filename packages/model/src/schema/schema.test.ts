import { describe, expect, test } from 'vitest';
import { schema } from './index';

describe('schema', () => {
  test('has only what a version with a migration has added', () => {
    expect(Object.keys(schema.nodes)).toEqual(['doc', 'paragraph', 'text']);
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
});
