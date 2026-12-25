/*
 * Finds keywords, text and so on in code. This file brings the languages with it, so
 * it is loaded only when a document has code in one of them.
 */
import type { CodeLanguage } from '@nib0-ui/model';
import type { LanguageFn } from 'highlight.js';
import core from 'highlight.js/lib/core';
import bash from 'highlight.js/lib/languages/bash';
import cpp from 'highlight.js/lib/languages/cpp';
import csharp from 'highlight.js/lib/languages/csharp';
import css from 'highlight.js/lib/languages/css';
import go from 'highlight.js/lib/languages/go';
import java from 'highlight.js/lib/languages/java';
import javascript from 'highlight.js/lib/languages/javascript';
import json from 'highlight.js/lib/languages/json';
import php from 'highlight.js/lib/languages/php';
import python from 'highlight.js/lib/languages/python';
import rust from 'highlight.js/lib/languages/rust';
import sql from 'highlight.js/lib/languages/sql';
import typescript from 'highlight.js/lib/languages/typescript';
import html from 'highlight.js/lib/languages/xml';
import yaml from 'highlight.js/lib/languages/yaml';

const LANGUAGES: Readonly<Record<CodeLanguage, LanguageFn>> = {
  bash,
  cpp,
  csharp,
  css,
  go,
  html,
  java,
  javascript,
  json,
  php,
  python,
  rust,
  sql,
  typescript,
  yaml,
};
// Our own, so that another highlight.js on the page keeps its languages.
const highlighter = core.newInstance();
for (const [name, language] of Object.entries(LANGUAGES)) {
  highlighter.registerLanguage(name, language);
}

/** The design has four colors: keywords, names and numbers, text, and comments. */
export type TokenKind = 'keyword' | 'name' | 'string' | 'comment';
export interface Token {
  readonly from: number;
  readonly to: number;
  readonly kind: TokenKind;
}

const KINDS: Readonly<Record<string, TokenKind>> = {
  keyword: 'keyword',
  literal: 'keyword',
  meta: 'keyword',
  name: 'keyword',
  'selector-tag': 'keyword',
  type: 'keyword',
  attr: 'name',
  attribute: 'name',
  built_in: 'name',
  number: 'name',
  'selector-class': 'name',
  'selector-id': 'name',
  title: 'name',
  regexp: 'string',
  string: 'string',
  symbol: 'string',
  comment: 'comment',
  doctag: 'comment',
  quote: 'comment',
};

export function findTokens(code: string, language: CodeLanguage): readonly Token[] {
  const { value } = highlighter.highlight(code, { language, ignoreIllegals: true });
  const isScript = language === 'javascript' || language === 'typescript';
  const tokens: Token[] = [];
  const open: (TokenKind | null)[] = [];
  let at = 0;
  for (const [part, name] of value.matchAll(
    /<span class="(?:hljs-)?([\w-]*)[^"]*">|<\/span>|&[^;]+;|[^<&]+/g,
  )) {
    if (part === '</span>') {
      open.pop();
    } else if (part.startsWith('<')) {
      // Code inside a text, such as `${total}`, has colors of its own.
      const isPlain = name === 'subst' || (isScript && name === 'attr');
      open.push(isPlain ? null : (KINDS[name] ?? open.at(-1) ?? null));
    } else {
      const from = at;
      at += part.startsWith('&') ? 1 : part.length;
      const kind = open.at(-1);
      const last = tokens.at(-1);
      if (kind && last?.to === from && last.kind === kind) {
        tokens[tokens.length - 1] = { ...last, to: at };
      } else if (kind) {
        tokens.push({ from, to: at, kind });
      }
    }
  }
  return tokens;
}
