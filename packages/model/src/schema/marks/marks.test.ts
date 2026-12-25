import { describe, expect, test } from 'vitest';
import { validateDocument } from '../../validate';
import {
  isDarkColor,
  nearestHighlight,
  nearestTextColor,
  TEXT_COLOR_VALUES,
  TEXT_COLORS,
} from './colors';
import { isSafeHref, toSafeHref } from './link';

const withMark = (type: string, attrs: object) =>
  validateDocument({
    type: 'doc',
    content: [
      { type: 'paragraph', content: [{ type: 'text', text: 'a', marks: [{ type, attrs }] }] },
    ],
  }).ok;

describe('links', () => {
  test.each([
    ['https://example.com/a?b=c#d', 'https://example.com/a?b=c#d'],
    [' example.com ', 'https://example.com'],
    ['example.com:8080/a b', 'https://example.com:8080/a%20b'],
    ['someone@example.com', 'mailto:someone@example.com'],
    ['tel:+123', 'tel:+123'],
    ['HTTP://EXAMPLE.COM', 'HTTP://EXAMPLE.COM'],
  ])('%s is understood', (typed, href) => {
    expect(toSafeHref(typed)).toBe(href);
  });

  test.each([
    '',
    'word',
    'javascript:alert(1)',
    'JavaScript:alert(1)//example.com',
    'java\nscript:alert(1)',
    'data:text/html,<script>',
    'vbscript:x',
    'file:///etc/passwd',
    '//example.com',
    `https://example.com/${'a'.repeat(2048)}`,
  ])('%j is refused everywhere', (typed) => {
    expect(isSafeHref(typed)).toBe(false);
    expect(toSafeHref(typed)).toBeNull();
    expect(withMark('link', { href: typed })).toBe(false);
  });
});

describe('text colors', () => {
  test('every color is its own closest color', () => {
    for (const name of TEXT_COLORS) expect(nearestTextColor(TEXT_COLOR_VALUES[name])).toBe(name);
  });

  test.each([
    ['#ff0000', 'red'],
    ['red', 'red'],
    ['rgb(255, 0, 0)', 'red'],
    ['#0563C1', 'blue'],
    ['#00f', 'blue'],
    ['navy', 'blue-deep'],
    ['#7f7f7f', 'gray'],
  ])('%s becomes %s', (value, name) => {
    expect(nearestTextColor(value)).toBe(name);
  });

  test.each([
    '#000',
    'black',
    'rgb(0, 0, 0)',
    '#1a1a1a',
    '#fff',
    'windowtext',
    'inherit',
    'url(x)',
  ])('%s is not a color of its own', (value) => {
    expect(nearestTextColor(value)).toBeNull();
  });
});

test.each<[string, object, boolean]>([
  ['font_family', { font: 'georgia' }, true],
  ['font_family', { font: 'x"; color: red' }, false],
  ['font_size', { size: 14.5 }, true],
  ['font_size', { size: 5 }, false],
  ['font_size', { size: 97 }, false],
  ['font_size', { size: 11.3 }, false],
  ['font_size', { size: '11' }, false],
  ['highlight', { color: 'yellow' }, true],
  ['highlight', { color: 'gray' }, false],
  ['text_color', { color: 'blue-deep' }, true],
  ['text_color', { color: '#ff0000' }, false],
  ['text_color', { color: 'toString' }, false],
])('%s with %j is valid: %s', (type, attrs, valid) => {
  expect(withMark(type, attrs)).toBe(valid);
});

describe('the background of pasted text', () => {
  test.each([
    ['yellow', 'yellow'],
    ['#ffff00', 'yellow'],
    ['lime', 'green'],
    ['aqua', 'teal'],
    ['fuchsia', 'pink'],
    ['rgb(0, 0, 255)', 'blue'],
    ['red', 'red'],
    ['#ff9900', 'orange'],
    ['#d9d2e9', 'purple'],
    ['#808080', null],
    ['white', null],
    ['transparent', null],
    ['', null],
  ])('%s is highlighted in %s', (value, name) => expect(nearestHighlight(value)).toBe(name));

  test('is dark or light', () => {
    expect(['#0d1117', 'navy', 'rgb(43, 43, 43)'].map(isDarkColor)).toEqual([true, true, true]);
    expect(['#ffffff', 'yellow', 'transparent'].map(isDarkColor)).toEqual([false, false, false]);
  });
});
