import { describe, expect, test } from 'vitest';
import { schema } from '../schema';
import { DEFAULT_LIMITS, validateDocument, type DocumentLimits } from './index';

const text = (value: string, extra: object = {}) => ({ type: 'text', text: value, ...extra });
const paragraph = (...content: unknown[]) => ({ type: 'paragraph', content });
const item = () => ({ type: 'list_item', content: [paragraph()] });
const list = (attrs: object, ...content: unknown[]) => ({ type: 'list', attrs, content });
const codeBlock = (attrs: object, ...content: unknown[]) => ({
  type: 'code_block',
  attrs,
  content,
});
const table = (attrs: object = {}, ...content: unknown[]) => ({
  type: 'table',
  content: [
    {
      type: 'table_row',
      content: [{ type: 'table_cell', attrs, content: content.length ? content : [paragraph()] }],
    },
  ],
});
const doc = (...content: unknown[]) => ({ type: 'doc', content });

function code(input: unknown, limits?: DocumentLimits): string {
  const result = validateDocument(input, limits);
  return result.ok ? 'ok' : result.error.code;
}

describe('valid documents', () => {
  test('come back as the shared schema with nothing changed', () => {
    const input = doc(paragraph(text('Hello')), { type: 'paragraph' });
    const result = validateDocument(input);
    if (!result.ok) throw new Error(result.error.code);
    expect(result.doc.type).toBe(schema.nodes.doc);
    // Yjs doesn't store a format that is not set. ProseMirror writes it as null.
    const attrs = { align: null, indent: null, line_spacing: null };
    expect(result.doc.toJSON()).toEqual(
      doc({ ...paragraph(text('Hello')), attrs }, { type: 'paragraph', attrs }),
    );
  });
});

describe('refused documents', () => {
  test.each<[string, unknown]>([
    ['null', null],
    ['a string', 'doc'],
    ['a list', []],
    ['no type', {}],
    ['a paragraph as the root', paragraph(text('a'))],
    ['content that is not a list', { type: 'doc', content: {} }],
    ['a child that is not a node', doc(null)],
    ['a node without a type', doc({ content: [] })],
    ['empty text', doc(paragraph(text('')))],
    ['text that is not a string', doc(paragraph({ type: 'text', text: 1 }))],
    ['content inside text', doc(paragraph(text('a', { content: [] })))],
    ['marks that are not a list', doc(paragraph(text('a', { marks: {} })))],
    ['attributes that are not an object', doc({ type: 'paragraph', attrs: [] })],
    // ProseMirror would drop this text without an error.
    ['text on a paragraph', doc({ type: 'paragraph', text: 'lost' })],
  ])('malformed: %s', (_name, input) => {
    expect(code(input)).toBe('malformed');
  });

  test.each<[string, unknown]>([
    ['a node', doc({ type: 'video' })],
    ['a mark', doc(paragraph(text('a', { marks: [{ type: 'blink' }] })))],
    ['a name from Object.prototype', doc({ type: 'constructor' })],
    [
      'a mark name from Object.prototype',
      doc(paragraph(text('a', { marks: [{ type: 'toString' }] }))),
    ],
  ])('unknown type: %s', (_name, input) => {
    expect(code(input)).toBe('unknown_type');
  });

  // ProseMirror would drop these without an error.
  test.each(['level', 'constructor'])('unknown attribute: %s', (name) => {
    expect(code(doc({ type: 'paragraph', attrs: { [name]: 'x' } }))).toBe('unknown_attribute');
  });

  test.each<[string, unknown]>([
    ['no paragraph', doc()],
    ['text directly in the document', doc(text('a'))],
    ['a paragraph in a paragraph', doc(paragraph(paragraph()))],
    ['a document in a document', doc(doc(paragraph()))],
    ['a quote without a block', doc({ type: 'blockquote' })],
    ['a paragraph in a heading', doc({ type: 'heading', content: [paragraph()] })],
    ['text in a divider', doc({ type: 'divider', content: [text('a')] })],
    ['a hard break outside a paragraph', doc({ type: 'hard_break' })],
    ['a list without an item', doc({ type: 'list' })],
    ['an item without a block', doc(list({}, { type: 'list_item' }))],
    ['a paragraph directly in a list', doc(list({}, paragraph()))],
    ['an item outside a list', doc(item())],
    ...[{ kind: 'dots' }, { kind: null }, { start: -1 }, { start: 1.5 }, { start: 40_000 }].map(
      (attrs): [string, unknown] => [
        `a list with ${JSON.stringify(attrs)}`,
        doc(list(attrs, item())),
      ],
    ),
    ['an item that is half checked', doc(list({}, { ...item(), attrs: { checked: 'mixed' } }))],
    ...[
      ...['left', 'center; color: red', 1].map((align) => ({ align })),
      ...[0, 18, 324, -36, '36'].map((indent) => ({ indent })),
      ...[0, 1.2, 3, '1.5'].map((spacing) => ({ line_spacing: spacing })),
    ].flatMap((attrs) =>
      ['paragraph', 'heading'].map((type): [string, unknown] => [
        `a ${type} with ${JSON.stringify(attrs)}`,
        doc({ type, attrs }),
      ]),
    ),
    ['bold code', doc(codeBlock({}, text('a', { marks: [{ type: 'bold' }] })))],
    ['a line break as a node in code', doc(codeBlock({}, { type: 'hard_break' }))],
    ['a paragraph in code', doc(codeBlock({}, paragraph()))],
    ...[{ language: 'cobol' }, { language: 1 }, { line_numbers: null }, { wrap: 'true' }].map(
      (attrs): [string, unknown] => [`code with ${JSON.stringify(attrs)}`, doc(codeBlock(attrs))],
    ),
    ['a callout without a block', doc({ type: 'callout' })],
    ['a table without a row', doc({ type: 'table' })],
    ['a row without a cell', doc({ type: 'table', content: [{ type: 'table_row' }] })],
    ['a table in a quote', doc({ type: 'blockquote', content: [table()] })],
    ['a table in a table', doc(table({}, table()))],
    ...[
      { colspan: 0 },
      { rowspan: 1001 },
      { colspan: '2' },
      { header: 'yes' },
      { background: 'x' },
    ].map((attrs): [string, unknown] => [
      `a cell with ${JSON.stringify(attrs)}`,
      doc(table(attrs, paragraph())),
    ]),
    ...[[], [0], ['50'], 'wide'].map((widths): [string, unknown] => [
      `a table with widths ${JSON.stringify(widths)}`,
      doc({ ...table(), attrs: { widths } }),
    ]),
    ...['note', null].map((kind): [string, unknown] => [
      `a callout of kind ${JSON.stringify(kind)}`,
      doc({ type: 'callout', attrs: { kind }, content: [paragraph()] }),
    ]),
    ...[0, 7, 1.5, '1', null].map((level): [string, unknown] => [
      `a heading of level ${JSON.stringify(level)}`,
      doc({ type: 'heading', attrs: { level } }),
    ]),
  ])('invalid content: %s', (_name, input) => {
    expect(code(input)).toBe('invalid_content');
  });

  test('errors never repeat text from the document', () => {
    const result = validateDocument(doc(paragraph(text('SECRET'), paragraph(text('SECRET')))));
    expect(result.ok).toBe(false);
    expect(JSON.stringify(result)).not.toContain('SECRET');
  });
});

describe('limits', () => {
  const input = doc(paragraph(text('abc')), paragraph(text('de')));

  test('a document exactly at every limit is accepted', () => {
    expect(code(input, { maxDepth: 3, maxNodes: 5, maxTextLength: 5 })).toBe('ok');
  });

  test.each<[string, Partial<DocumentLimits>]>([
    ['too_deep', { maxDepth: 2 }],
    ['too_many_nodes', { maxNodes: 4 }],
    ['too_much_text', { maxTextLength: 4 }],
  ])('one over the limit: %s', (expected, limit) => {
    expect(code(input, { ...DEFAULT_LIMITS, ...limit })).toBe(expected);
  });

  test('very deep input is refused without overflowing the stack', () => {
    let nested: object = { type: 'paragraph' };
    for (let level = 0; level < 100_000; level++) nested = paragraph(nested);
    expect(code(doc(nested))).toBe('too_deep');
  });

  test('input that contains itself is refused', () => {
    const loop: { type: string; content: unknown[] } = { type: 'paragraph', content: [] };
    loop.content.push(loop);
    expect(code(doc(loop))).toBe('too_deep');
  });
});
