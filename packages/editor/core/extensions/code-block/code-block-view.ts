import { CODE_LANGUAGES } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import type { NodeViewConstructor } from 'prosemirror-view';
import { changeAttribute, connectKeys, createChoice, createIcon } from '../../node-view-controls';

const PLAIN = 'Plain text';
const ICONS = {
  numbers: 'M10 6h11M10 12h11M10 18h11M4 6h1v4M4 10h2M6 18H4c0-1 2-2 2-3s-1-1.5-2-1',
  wrap: 'M3 6h18M3 12h15a3 3 0 1 1 0 6h-4M16 16l-2 2 2 2M3 18h7',
  copy: 'M10 8h10a2 2 0 0 1 2 2v10a2 2 0 0 1-2 2H10a2 2 0 0 1-2-2V10a2 2 0 0 1 2-2zM4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2',
};
const COPIED_MS = 2000;

/** Code below a bar with its language and settings. Styles hide what a reader can't use. */
export const codeBlockView: NodeViewConstructor = (block, view, getPos) => {
  const { ownerDocument } = view.dom;
  const create = <K extends keyof HTMLElementTagNameMap>(tag: K, className = '') => {
    const element = ownerDocument.createElement(tag);
    if (className) element.className = className;
    return element;
  };
  let current = block;
  const dom = create('div', 'nib-code');

  const button = (label: string, icon: string, press: () => void) => {
    const element = create('button');
    element.type = 'button';
    element.ariaLabel = label;
    element.title = label;
    element.append(createIcon(dom, icon).svg);
    // The cursor stays where it is, and phones don't open the keyboard.
    element.addEventListener('mousedown', (event) => event.preventDefault());
    element.addEventListener('click', press);
    return element;
  };
  const toggle = (label: string, icon: string, name: string) =>
    button(label, icon, () => changeAttribute(view, getPos, name, !current.attrs[name]));

  const bar = create('div', 'nib-code-bar');
  const name = create('span', 'nib-code-name');
  const languages = createChoice(
    view,
    'Language',
    [
      { value: '', label: PLAIN },
      ...CODE_LANGUAGES.map((language) => ({ value: language.name, label: language.label })),
    ],
    (language) => changeAttribute(view, getPos, 'language', language || null),
  );
  const status = create('span', 'nib-code-status');
  status.setAttribute('role', 'status');
  const numbers = toggle('Line numbers', ICONS.numbers, 'line_numbers');
  const wrap = toggle('Wrap long lines', ICONS.wrap, 'wrap');
  let timer: ReturnType<typeof setTimeout> | undefined;
  const copy = button('Copy code', ICONS.copy, async () => {
    clearTimeout(timer);
    try {
      await navigator.clipboard.writeText(current.textContent);
      status.textContent = 'Copied';
    } catch {
      status.textContent = 'Not copied. Select the code and copy it.';
    }
    timer = setTimeout(() => (status.textContent = ''), COPIED_MS);
  });
  bar.contentEditable = 'false';
  bar.append(name, languages, status, numbers, wrap, copy);
  connectKeys(view, bar);

  // The numbers are beside the text and not in it, where they would get in the way of
  // the cursor. A line that goes on below needs its text here too, to be as high.
  const body = create('div', 'nib-code-body');
  const lines = create('div', 'nib-code-lines');
  lines.contentEditable = 'false';
  lines.ariaHidden = 'true';
  const pre = create('pre');
  // Chromium makes what scrolls a Tab stop. The cursor scrolls it already. Not in other
  // browsers: they have no such stop, and in Firefox a click would then take the focus.
  if ('userAgentData' in navigator) pre.tabIndex = -1;
  const contentDOM = create('code');
  contentDOM.setAttribute('spellcheck', 'false');
  contentDOM.setAttribute('autocapitalize', 'off');
  contentDOM.setAttribute('autocorrect', 'off');
  pre.append(contentDOM);
  body.append(lines, pre);
  dom.append(bar, body);

  const showLines = ({ attrs, textContent }: Node) => {
    const texts = attrs['line_numbers'] ? textContent.split('\n') : [];
    while (lines.childElementCount > texts.length) lines.lastElementChild!.remove();
    while (lines.childElementCount < texts.length) lines.append(create('div'));
    dom.style.setProperty('--digits', `${String(texts.length).length}`);
    let line = lines.firstElementChild;
    for (const text of texts) {
      const shown = attrs['wrap'] ? text : '';
      if (line!.textContent !== shown) line!.textContent = shown;
      line = line!.nextElementSibling;
    }
  };
  const show = (node: Node) => {
    const { language, line_numbers: hasNumbers, wrap: isWrapped } = node.attrs;
    languages.value = language ?? '';
    name.textContent = CODE_LANGUAGES.find((l) => l.name === language)?.label ?? PLAIN;
    numbers.ariaPressed = String(hasNumbers);
    wrap.ariaPressed = String(isWrapped);
    dom.toggleAttribute('data-line-numbers', hasNumbers);
    dom.toggleAttribute('data-wrap', isWrapped);
    showLines(node);
  };
  show(block);

  return {
    dom,
    contentDOM,
    update(node) {
      if (node.type !== block.type) return false;
      if (node !== current) show((current = node));
      return true;
    },
    stopEvent: ({ target }) => bar.contains(target as Element),
    ignoreMutation: (mutation) =>
      mutation.type !== 'selection' && !contentDOM.contains(mutation.target),
    destroy: () => clearTimeout(timer),
  };
};
