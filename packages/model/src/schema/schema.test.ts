import { describe, expect, test } from 'vitest';
import { schema } from './index';

describe('schema', () => {
  test('has only a document, paragraphs and text', () => {
    expect(Object.keys(schema.nodes)).toEqual(['doc', 'paragraph', 'text']);
    expect(Object.keys(schema.marks)).toEqual([]);
  });

  test('the smallest document is one empty paragraph', () => {
    expect(schema.topNodeType.createAndFill()?.toJSON()).toEqual({
      type: 'doc',
      content: [{ type: 'paragraph' }],
    });
  });

  test('a paragraph is written as <p> and read from <p>', () => {
    const { spec } = schema.nodes.paragraph;
    expect(spec.toDOM?.(schema.node('paragraph'))).toEqual(['p', 0]);
    expect(spec.parseDOM).toEqual([{ tag: 'p' }]);
  });
});
