import type { Node } from 'prosemirror-model';
import type { Selection } from 'prosemirror-state';

export interface TextCount {
  readonly words: number;
  /** With spaces. An emoji counts as one, or more when it is made of several. */
  readonly characters: number;
}

const NOTHING: TextCount = { words: 0, characters: 0 };
const add = (a: TextCount, b: TextCount): TextCount => ({
  words: a.words + b.words,
  characters: a.characters + b.characters,
});

/** Chinese and Japanese have no spaces between words. Each letter counts, as in Word. */
const LETTER_WORDS = /[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/gu;
const HAS_LETTER = /[\p{L}\p{N}]/u;
const PAIRS = /[\ud800-\udbff][\udc00-\udfff]/g;

function countString(text: string): TextCount {
  let letters = 0;
  const others = text.replace(LETTER_WORDS, () => (letters++, ' '));
  const words = others.split(/\s+/).filter((word) => HAS_LETTER.test(word)).length;
  return { words: letters + words, characters: text.length - (text.match(PAIRS)?.length ?? 0) };
}

/** A line break separates words, but is not a character. */
function countBlock(block: Node, from = 0, to = block.content.size): TextCount {
  const breaks = { count: 0 };
  const text = block.textBetween(from, to, '', () => (breaks.count++, '\n'));
  const { words, characters } = countString(text);
  return { words, characters: characters - breaks.count };
}

const known = new WeakMap<Node, TextCount>();

/** All text: also in lists, tables, code and captions. After a change it reads only the new blocks. */
export function countText(node: Node): TextCount {
  let count = known.get(node);
  if (!count) {
    count = node.isTextblock ? countBlock(node) : NOTHING;
    if (!node.isTextblock) node.forEach((child) => (count = add(count!, countText(child))));
    known.set(node, count);
  }
  return count;
}

/** The text that is selected, or null when there is none. */
export function countSelected(doc: Node, { ranges }: Selection): TextCount | null {
  let count = NOTHING;
  for (const { $from, $to } of ranges) {
    doc.nodesBetween($from.pos, $to.pos, (node, pos) => {
      const start = pos + 1;
      const isWhole = $from.pos <= start && $to.pos >= start + node.content.size;
      if (isWhole) count = add(count, countText(node));
      else if (node.isTextblock) {
        const from = Math.max(0, $from.pos - start);
        const to = Math.min(node.content.size, $to.pos - start);
        if (from < to) count = add(count, countBlock(node, from, to));
      }
      return !isWhole && !node.isTextblock;
    });
  }
  return count.characters ? count : null;
}
