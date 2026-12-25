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
  const surfaces = ['--if-desk', '--if-page', '--if-panel'];
  const papers = names.filter((name) => name.startsWith('--if-paper-'));
  const inks = names.filter((name) => name.startsWith('--if-ink-'));

  it('has the same values as the design system', () => {
    const shared = new Map([...tokens].filter(([name]) => !name.startsWith('--if-ink-')));
    expect(Object.fromEntries(shared)).toEqual(Object.fromEntries(designTokens[theme]));
  });

  it('keeps text readable', () => {
    expectContrast(['--if-text', '--if-muted'], [...surfaces, '--if-hover', ...papers], 4.5);
    expectContrast(['--if-accent-text'], [...surfaces, '--if-accent-soft', ...papers], 4.5);
    expectContrast(['--if-on-accent'], ['--if-accent', '--if-accent-hover'], 4.5);
    expectContrast(['--if-on-danger'], ['--if-danger'], 4.5);
    for (const status of ['info', 'success', 'warning', 'danger']) {
      expectContrast([`--if-${status}`], ['--if-page', '--if-panel', `--if-${status}-soft`], 4.5);
    }
  });

  it('keeps the outlines of controls visible', () => {
    expectContrast(['--if-control'], surfaces, 3);
  });

  it('keeps the 20 text colors readable on every page color', () => {
    expect(inks).toHaveLength(20);
    expect(papers).toHaveLength(6);
    expectContrast(inks, ['--if-page', ...papers], 4.6);
  });
});
