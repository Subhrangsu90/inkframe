import { createSetup, DEFAULT_EXTENSIONS } from '@nib0-ui/editor/core';
import { schema } from '@nib0-ui/model';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

describe('the controls of a block', () => {
  let view: EditorView;
  afterEach(() => view.destroy());

  /** A callout with a paragraph and code in it, and a paragraph below. */
  function open() {
    const text = (name: string) => schema.node(name, null, schema.text(name));
    const doc = schema.node('doc', null, [
      schema.node('callout', null, [text('paragraph'), text('code_block')]),
      text('paragraph'),
    ]);
    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    view = new EditorView(document.body.appendChild(document.createElement('div')), {
      state: EditorState.create({ doc, plugins: [...plugins] }),
    });
  }
  const cursorIn = (index: number) => {
    const found: number[] = [];
    view.state.doc.descendants((node, pos) => void (node.isTextblock && found.push(pos + 1)));
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, found[index])));
    view.focus();
  };
  const press = (key: string, more: KeyboardEventInit = {}) => {
    const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true, ...more });
    document.activeElement!.dispatchEvent(event);
    return event.defaultPrevented;
  };
  const focused = () => document.activeElement!.getAttribute('aria-label');

  it('are reached with Esc and then Tab from their own block', () => {
    open();
    for (const [index, label] of ['Kind of callout', 'Language'].entries()) {
      cursorIn(index);
      press('Escape');
      expect(press('Tab')).toBe(true);
      expect(focused()).toBe(label);
      press('Escape');
      expect(view.hasFocus()).toBe(true);
    }
    cursorIn(2);
    press('Escape');
    expect(press('Tab')).toBe(false);
    cursorIn(1);
    press('Escape');
    press('Shift', { shiftKey: true });
    expect(press('Tab', { shiftKey: true })).toBe(false);
  });

  it('are left with Tab after the last one and before the first one', () => {
    open();
    cursorIn(1);
    press('Escape');
    const seen = ['Tab', 'Tab', 'Tab', 'Tab'].map((key) => (press(key), focused()));
    expect(seen).toEqual(['Language', 'Line numbers', 'Wrap long lines', 'Copy code']);
    press('Tab');
    expect(view.hasFocus()).toBe(true);
    press('Escape');
    press('Tab');
    press('Tab', { shiftKey: true });
    expect(view.hasFocus()).toBe(true);
  });

  it('are no Tab stops of their own, and out of reach for a reader', () => {
    open();
    for (const control of view.dom.querySelectorAll<HTMLElement>('select, button')) {
      expect(control.tabIndex).toBe(-1);
    }
    view.setProps({ editable: () => false });
    cursorIn(1);
    press('Escape');
    press('Tab');
    expect(focused()).toBeNull();
  });
});
