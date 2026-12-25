/** Hues a writer can choose, each in two tones. Stored by name, so both themes can differ. */
const HUES = [
  'gray',
  'red',
  'orange',
  'brown',
  'olive',
  'green',
  'teal',
  'blue',
  'purple',
  'pink',
] as const;
type Hue = (typeof HUES)[number];

export type TextColor = Hue | `${Hue}-deep`;
export const TEXT_COLORS: readonly TextColor[] = [
  ...HUES,
  ...HUES.map((hue) => `${hue}-deep` as const),
];

export const HIGHLIGHT_COLORS = [
  'yellow',
  'orange',
  'red',
  'pink',
  'purple',
  'blue',
  'teal',
  'green',
] as const;
export type HighlightColor = (typeof HIGHLIGHT_COLORS)[number];

/** The values of `--nib-ink-*` in the light theme, to find the closest one to a pasted color. */
export const TEXT_COLOR_VALUES: Readonly<Record<TextColor, string>> = {
  gray: '#696c75',
  red: '#cf2a29',
  orange: '#ae5105',
  brown: '#986002',
  olive: '#707004',
  green: '#007d38',
  teal: '#097974',
  blue: '#016bd0',
  purple: '#874cd4',
  pink: '#c22d84',
  'gray-deep': '#41444d',
  'red-deep': '#8e000b',
  'orange-deep': '#723202',
  'brown-deep': '#623c01',
  'olive-deep': '#474700',
  'green-deep': '#005021',
  'teal-deep': '#044d4a',
  'blue-deep': '#004387',
  'purple-deep': '#5f18a4',
  'pink-deep': '#860257',
};

/** Names that Word and older web pages write instead of a value. */
const NAMED: Readonly<Record<string, string>> = {
  aqua: '#00ffff',
  blue: '#0000ff',
  brown: '#a52a2a',
  fuchsia: '#ff00ff',
  gray: '#808080',
  green: '#008000',
  grey: '#808080',
  lime: '#00ff00',
  maroon: '#800000',
  navy: '#000080',
  olive: '#808000',
  orange: '#ffa500',
  pink: '#ffc0cb',
  purple: '#800080',
  red: '#ff0000',
  teal: '#008080',
  yellow: '#ffff00',
};

/** Red, green and blue from 0 to 255, or null for anything that is not a plain color. */
function parse(value: string): number[] | null {
  const text = NAMED[value.trim().toLowerCase()] ?? value.trim().toLowerCase();
  const hex = /^#([0-9a-f]{3}|[0-9a-f]{6})$/.exec(text)?.[1];
  if (hex) {
    const digits = hex.length === 3 ? hex.replace(/./g, '$&$&') : hex;
    return [0, 2, 4].map((start) => parseInt(digits.slice(start, start + 2), 16));
  }
  const rgb = /^rgb\(\s*(\d{1,3})[\s,]+(\d{1,3})[\s,]+(\d{1,3})\s*\)$/.exec(text);
  return rgb && rgb.slice(1).map((part) => Math.min(255, Number(part)));
}

/** Oklab: lightness and two color axes. Equal distances look equally different. */
function toLab(rgb: number[]): [number, number, number] {
  const [r, g, b] = rgb.map((part) => {
    const share = part / 255;
    return share <= 0.04045 ? share / 12.92 : ((share + 0.055) / 1.055) ** 2.4;
  }) as [number, number, number];
  const l = Math.cbrt(0.4122214708 * r + 0.5363325363 * g + 0.0514459929 * b);
  const m = Math.cbrt(0.2119034982 * r + 0.6806995451 * g + 0.1073969566 * b);
  const s = Math.cbrt(0.0883024619 * r + 0.2817188376 * g + 0.6299787005 * b);
  return [
    0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s,
    1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s,
    0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s,
  ];
}

const swatches = TEXT_COLORS.map((name) => [name, toLab(parse(TEXT_COLOR_VALUES[name])!)] as const);

/**
 * The closest color a writer can choose. Null for almost black, which is what other
 * programs write for normal text, and for almost white, which can't be read here.
 */
export function nearestTextColor(value: string): TextColor | null {
  const rgb = parse(value);
  if (!rgb) return null;
  const [light, a, b] = toLab(rgb);
  if (light > 0.93 || (light < 0.34 && Math.hypot(a, b) < 0.03)) return null;
  let best: { name: TextColor; distance: number } | null = null;
  for (const [name, [l2, a2, b2]] of swatches) {
    const distance = Math.hypot(light - l2, a - a2, b - b2);
    if (!best || distance < best.distance) best = { name, distance };
  }
  return best?.name ?? null;
}

/** Where each highlight is on the color wheel of Oklab, in degrees. */
const HIGHLIGHT_ANGLES: Readonly<Record<HighlightColor, number>> = {
  red: 25,
  orange: 65,
  yellow: 105,
  green: 150,
  teal: 195,
  blue: 255,
  purple: 305,
  pink: 345,
};

/** The highlight closest to the background of pasted text. Null for black, white and gray. */
export function nearestHighlight(value: string): HighlightColor | null {
  const rgb = parse(value);
  if (!rgb) return null;
  const [, a, b] = toLab(rgb);
  if (Math.hypot(a, b) < 0.03) return null;
  const angle = (Math.atan2(b, a) * 180) / Math.PI;
  const away = (color: HighlightColor) => {
    const turn = Math.abs(angle - HIGHLIGHT_ANGLES[color] + 720) % 360;
    return Math.min(turn, 360 - turn);
  };
  return HIGHLIGHT_COLORS.reduce((best, color) => (away(color) < away(best) ? color : best));
}

/** Whether a background is so dark that the text on it has to be light. */
export function isDarkColor(value: string): boolean {
  const rgb = parse(value);
  return !!rgb && toLab(rgb)[0] < 0.5;
}
