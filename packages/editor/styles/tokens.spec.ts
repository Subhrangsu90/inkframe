import { TEXT_COLOR_VALUES } from '@nib0-ui/model';
import { readFileSync } from 'node:fs';

type Theme = 'light' | 'dark';

const read = (path: string) => readFileSync(path, 'utf8').replaceAll('\r', '');
const design = read('docs/design-system/tokens.css');
const code = read('packages/editor/styles/tokens.css');

/** Every token in a piece of CSS, without comments, quotes and line breaks. */
const tokensIn = (css: string) =>
  new Map(
    [...css.replace(/\/\*[\s\S]*?\*\//g, '').matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((match) => [
      match[1] as string,
      (match[2] as string).replace(/\s+/g, ' ').replaceAll('"', "'"),
    ]),
  );

const inTheme = (tokens: Map<string, string>, theme: Theme) =>
  new Map(
    [...tokens].map(([name, value]) => [
      name,
      value.replace(/light-dark\((#\w+), (#\w+)\)/g, theme === 'light' ? '$1' : '$2'),
    ]),
  );

const darkStart = design.indexOf('\n[data-theme="dark"] {');
const darkEnd = design.indexOf('\n}', darkStart);
const designLight = tokensIn(design.slice(0, darkStart) + design.slice(darkEnd));
const designTokens = {
  light: designLight,
  dark: new Map([...designLight, ...tokensIn(design.slice(darkStart, darkEnd))]),
};
const codeTokens = {
  light: inTheme(tokensIn(code), 'light'),
  dark: inTheme(tokensIn(code), 'dark'),
};

const luminance = (hex: string) => {
  const [r, g, b] = [1, 3, 5].map((start) => {
    const part = parseInt(hex.slice(start, start + 2), 16) / 255;
    return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const contrast = (a: string, b: string) => {
  const [dark, light] = [luminance(a), luminance(b)].sort((x, y) => x - y) as [number, number];
  return (light + 0.05) / (dark + 0.05);
};

describe.each(['light', 'dark'] as const)('design tokens, %s', (theme) => {
  const tokens = codeTokens[theme];
  const names = [...tokens.keys()];
  const color = (name: string) => {
    const value = tokens.get(name) ?? '';
    expect(value, name).toMatch(/^#[0-9a-f]{6}$/);
    return value;
  };
  const expectContrast = (fronts: string[], backs: string[], least: number) => {
    expect(fronts.length * backs.length).toBeGreaterThan(0);
    for (const front of fronts) {
      for (const back of backs) {
        expect(contrast(color(front), color(back)), `${front} on ${back}`).toBeGreaterThanOrEqual(
          least,
        );
      }
    }
  };
  const surfaces = ['--nib-desk', '--nib-page', '--nib-panel'];
  const papers = names.filter((name) => name.startsWith('--nib-paper-'));
  const inks = names.filter((name) => name.startsWith('--nib-ink-'));

  it('has the same values as the design system', () => {
    const shared = new Map([...tokens].filter(([name]) => !name.startsWith('--nib-ink-')));
    expect(Object.fromEntries(shared)).toEqual(Object.fromEntries(designTokens[theme]));
  });

  it('keeps text readable', () => {
    expectContrast(['--nib-text', '--nib-muted'], [...surfaces, '--nib-hover', ...papers], 4.5);
    expectContrast(['--nib-accent-text'], [...surfaces, '--nib-accent-soft', ...papers], 4.5);
    expectContrast(['--nib-on-accent'], ['--nib-accent', '--nib-accent-hover'], 4.5);
    expectContrast(['--nib-on-danger'], ['--nib-danger'], 4.5);
    for (const status of ['info', 'success', 'warning', 'danger']) {
      expectContrast(
        [`--nib-${status}`],
        ['--nib-page', '--nib-panel', `--nib-${status}-soft`],
        4.5,
      );
    }
  });

  it('keeps the outlines of controls visible', () => {
    expectContrast(['--nib-control'], surfaces, 3);
  });

  it('keeps the 20 text colors readable on every page color', () => {
    expect(inks).toHaveLength(20);
    expect(papers).toHaveLength(6);
    expectContrast(inks, ['--nib-page', ...papers], 4.6);
  });

  it('keeps text and the stronger text colors readable on every highlight', () => {
    const highlights = names.filter((name) => name.startsWith('--nib-highlight-'));
    expect(highlights).toHaveLength(8);
    const strong = inks.filter((name) => name.endsWith('-deep') === (theme === 'light'));
    expect(strong).toHaveLength(10);
    expectContrast(strong, [...highlights, '--nib-selection'], 4.5);
    expectContrast(['--nib-text'], highlights, 4.5);
  });

  it('knows the values that pasted colors are compared with', () => {
    if (theme === 'dark') return;
    expect(Object.fromEntries(inks.map((name) => [name.slice(10), tokens.get(name)]))).toEqual(
      TEXT_COLOR_VALUES,
    );
  });
});
