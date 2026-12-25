import type { NodeSpec } from 'prosemirror-model';

/** `aliases` are other names for it in Markdown and on web pages. */
export const CODE_LANGUAGES = [
  { name: 'bash', label: 'Bash', aliases: ['sh', 'shell', 'zsh', 'console'] },
  { name: 'cpp', label: 'C and C++', aliases: ['c', 'c++', 'h', 'hpp'] },
  { name: 'csharp', label: 'C#', aliases: ['cs', 'c#'] },
  { name: 'css', label: 'CSS', aliases: [] },
  { name: 'go', label: 'Go', aliases: ['golang'] },
  { name: 'html', label: 'HTML', aliases: ['xml', 'svg', 'xhtml'] },
  { name: 'java', label: 'Java', aliases: [] },
  { name: 'javascript', label: 'JavaScript', aliases: ['js', 'jsx', 'mjs', 'cjs'] },
  { name: 'json', label: 'JSON', aliases: ['jsonc'] },
  { name: 'php', label: 'PHP', aliases: [] },
  { name: 'python', label: 'Python', aliases: ['py'] },
  { name: 'rust', label: 'Rust', aliases: ['rs'] },
  { name: 'sql', label: 'SQL', aliases: ['postgresql', 'mysql'] },
  { name: 'typescript', label: 'TypeScript', aliases: ['ts', 'tsx', 'mts', 'cts'] },
  { name: 'yaml', label: 'YAML', aliases: ['yml'] },
] as const satisfies readonly { name: string; label: string; aliases: readonly string[] }[];
export type CodeLanguage = (typeof CODE_LANGUAGES)[number]['name'];

const isLanguage = (value: unknown): value is CodeLanguage =>
  CODE_LANGUAGES.some(({ name }) => name === value);

/** The language with this name or alias. Null for any other, which is shown as plain text. */
export const toCodeLanguage = (text: string): CodeLanguage | null => {
  const wanted = text.trim().toLowerCase();
  const language = CODE_LANGUAGES.find(
    ({ name, aliases }) => name === wanted || (aliases as readonly string[]).includes(wanted),
  );
  return language?.name ?? null;
};

/** The parts of an HTML element used here. This package also runs on the server, without a DOM. */
interface HtmlElement {
  readonly className: string;
  readonly dataset: Readonly<Record<string, string | undefined>>;
  querySelector(selector: string): { readonly className: string } | null;
}

/** `language-ts` on the block or on the code in it, as most programs write it. */
const readLanguage = (pre: HtmlElement): CodeLanguage | null => {
  const names = `${pre.className} ${pre.querySelector('code')?.className ?? ''}`;
  return toCodeLanguage(/(?:^|\s)lang(?:uage)?-(\S+)/.exec(names)?.[1] ?? '');
};

/**
 * Lines of code in one text, with a line break between them. The settings are
 * attributes, so changing one is safe while someone else types in the block.
 */
export const codeBlock: NodeSpec = {
  group: 'block',
  content: 'text*',
  marks: '',
  code: true,
  defining: true,
  attrs: {
    /** Null is plain text. */
    language: {
      default: null,
      validate: (language) => {
        if (language !== null && !isLanguage(language)) throw new RangeError('Unknown language.');
      },
    },
    line_numbers: { default: true, validate: 'boolean' },
    /** Whether long lines go on below, or can be scrolled sideways. */
    wrap: { default: false, validate: 'boolean' },
  },
  parseDOM: [
    {
      tag: 'pre',
      preserveWhitespace: 'full',
      getAttrs: (pre) => ({
        language: readLanguage(pre),
        line_numbers: pre.dataset['lineNumbers'] !== 'false',
        wrap: pre.dataset['wrap'] === 'true',
      }),
    },
  ],
  toDOM: ({ attrs: { language, line_numbers: lineNumbers, wrap } }) => [
    'pre',
    {
      ...(lineNumbers ? {} : { 'data-line-numbers': 'false' }),
      ...(wrap ? { 'data-wrap': 'true' } : {}),
    },
    ['code', isLanguage(language) ? { class: `language-${language}` } : {}, 0],
  ],
};
