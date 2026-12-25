import { toCodeLanguage } from '@nib0-ui/model';

/** What VS Code calls text that isn't code. */
const PROSE = ['markdown', 'plaintext'];
const MONOSPACE = /mono|consolas|menlo|courier/i;

/** A code block keeps its line breaks as text. */
export function readLineBreaks(root: ParentNode): void {
  // The last one only ends the last line.
  root.querySelectorAll('pre > br:last-child').forEach((end) => end.nextSibling || end.remove());
  for (const lineBreak of root.querySelectorAll('pre br')) lineBreak.replaceWith('\n');
}

/**
 * VS Code, and the editors built on it, write colored lines instead of a `pre`.
 * Several lines become a code block. One line, or a text file, is only text. `mode`
 * is the language, where the browser passes it on.
 */
export function readCodeLines(body: HTMLElement, mode: string | null): void {
  const doc = body.ownerDocument;
  const box = body.children.length === 1 ? (body.firstElementChild as HTMLElement) : null;
  if (box?.localName !== 'div' || !/^pre/.test(box.style.whiteSpace)) return;
  if (!MONOSPACE.test(box.style.fontFamily)) return;

  const lines = [...box.childNodes].map((line) => line.textContent!.replaceAll('\u00a0', ' '));
  // Whole lines end with a line break, and so with an empty line.
  if (lines.length > 1 && !lines.at(-1)!.trim()) lines.pop();
  if (lines.length === 1 || PROSE.includes(mode ?? '')) {
    const written = lines.filter((line) => line.trim());
    box.replaceWith(
      ...written.map((line) => {
        const paragraph = doc.createElement('p');
        paragraph.textContent = line;
        return paragraph;
      }),
    );
    return;
  }
  const block = doc.createElement('pre');
  const code = block.appendChild(doc.createElement('code'));
  const language = toCodeLanguage(mode ?? '');
  if (language) code.className = `language-${language}`;
  code.textContent = lines.join('\n');
  box.replaceWith(block);
}
