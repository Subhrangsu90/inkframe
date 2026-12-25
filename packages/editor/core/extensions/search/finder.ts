import type { Node } from 'prosemirror-model';

export interface SearchQuery {
  readonly text: string;
  readonly matchCase: boolean;
}

/** A place in the document. It never goes over the end of a block. */
export interface Match {
  readonly from: number;
  readonly to: number;
}

/** Stands for what is not text, such as a line break. Each takes one place, as in the document. */
const NOT_TEXT = '\ufffc';

/**
 * Text that is compared letter by letter, so it must keep its length. A space that
 * doesn't break a line looks like any other, and people can't type it in the field.
 */
const comparable = (text: string, matchCase: boolean): string => {
  const plain = text.replaceAll('\u00a0', ' ');
  if (matchCase) return plain;
  const lower = plain.toLowerCase();
  // A few letters become two, such as "İ". The places after them would be wrong.
  const same =
    lower.length === plain.length
      ? lower
      : [...plain]
          .map((letter) => {
            const small = letter.toLowerCase();
            return small.length === letter.length ? small : letter;
          })
          .join('');
  // Greek writes this letter differently at the end of a word.
  return same.replaceAll('ς', 'σ');
};

const textOf = (block: Node): string => {
  let text = '';
  block.forEach((child) => (text += child.isText ? child.text! : NOT_TEXT.repeat(child.nodeSize)));
  return text;
};

/**
 * Finds a text in every block that holds text: also in tables, lists, code and captions.
 * It remembers what it found in each block, so after a change it reads only the new ones.
 */
export class Finder {
  private readonly wanted: string;
  private readonly known = new WeakMap<Node, readonly number[]>();

  constructor(readonly query: SearchQuery) {
    this.wanted = comparable(query.text, query.matchCase);
  }

  find(doc: Node): readonly Match[] {
    const matches: Match[] = [];
    const { length } = this.wanted;
    if (!length) return matches;
    doc.descendants((node, pos) => {
      if (!node.isTextblock) return true;
      for (const start of this.startsIn(node)) {
        const from = pos + 1 + start;
        matches.push({ from, to: from + length });
      }
      return false;
    });
    return matches;
  }

  private startsIn(block: Node): readonly number[] {
    let starts = this.known.get(block) as number[] | undefined;
    if (starts) return starts;
    starts = [];
    const text = comparable(textOf(block), this.query.matchCase);
    const { wanted } = this;
    for (let at = text.indexOf(wanted); at >= 0; at = text.indexOf(wanted, at + wanted.length)) {
      starts.push(at);
    }
    this.known.set(block, starts);
    return starts;
  }
}
