import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import { createSetup, DEFAULT_EXTENSIONS, EditorService } from '@nib0-ui/editor/core';
import { EditorState } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { SlashMenu } from './slash-menu';

// The simulated browser has no layout, so the text is where `top` says. The window is 768 px high.
describe('SlashMenu', () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => cleanups.splice(0).forEach((cleanup) => cleanup()));

  async function open(top = 100) {
    const service = TestBed.configureTestingModule({ providers: [EditorService] }).inject(
      EditorService,
    );
    const readOnly = signal(false);
    const { schema, plugins, made } = createSetup(DEFAULT_EXTENSIONS);
    const text = document.body.appendChild(document.createElement('div'));
    const view = new EditorView(text, {
      state: EditorState.create({ schema, plugins: [...plugins] }),
      plugins: [service.connect(readOnly)],
    });
    view.coordsAtPos = () => ({ left: 1000, right: 1000, top, bottom: top + 20 });
    service.use(made.keys());
    const fixture = TestBed.createComponent(SlashMenu);
    fixture.componentRef.setInput('service', service);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    cleanups.push(() => (fixture.destroy(), view.destroy(), text.remove(), host.remove()));
    view.focus();

    const type = async (letters: string) => {
      for (const letter of letters) {
        const { from, to } = view.state.selection;
        const insert = () => view.state.tr.insertText(letter, from, to);
        if (!view.someProp('handleTextInput', (h) => h(view, from, to, letter, insert))) {
          view.dispatch(insert());
        }
      }
      await fixture.whenStable();
    };
    const press = async (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      view.dom.dispatchEvent(event);
      await fixture.whenStable();
      return event.defaultPrevented;
    };
    const list = () => host.querySelector<HTMLElement>('[role="listbox"]');
    const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
    const labels = () => options().map((o) => o.querySelector('span')?.firstChild?.textContent);
    /** The item that screen readers read. */
    const active = () =>
      document.getElementById(view.dom.getAttribute('aria-activedescendant') ?? '')?.textContent;
    return { fixture, view, readOnly, type, press, list, options, labels, active };
  }

  it('shows the blocks of the extensions, and searches as you type', async () => {
    const { type, labels, list } = await open();
    expect(list()).toBe(null);
    await type('/');
    expect(labels()).toEqual([
      'Heading 1',
      'Heading 2',
      'Heading 3',
      'Quote',
      'Bullet list',
      'Numbered list',
      'Task list',
      'Divider',
      'Code block',
      'Callout',
      'Table',
    ]);
    await type('LI');
    expect(labels()).toEqual(['Bullet list', 'Numbered list', 'Task list', 'Divider']);
    await type('st');
    expect(labels()).toEqual(['Bullet list', 'Numbered list', 'Task list']);
    await type('x');
    expect(list()).toBe(null);
  });

  it('finds a block by another word for it', async () => {
    const { type, labels } = await open();
    await type('/todo');
    expect(labels()).toEqual(['Task list']);
  });

  it('the arrow keys move and Enter chooses, while the focus stays in the text', async () => {
    const { view, type, press, active, list } = await open();
    await type('/');
    expect(active()).toContain('Heading 1');
    expect(view.dom.getAttribute('aria-controls')).toBe(list()!.id);
    await press('ArrowUp');
    expect(active()).toContain('Heading 1');
    expect(await press('ArrowDown')).toBe(true);
    expect(active()).toContain('Heading 2');
    await press('Enter');
    expect(view.dom.innerHTML).toContain('<h2>');
    expect(view.state.doc.textContent).toBe('');
    expect(list()).toBe(null);
    expect(document.activeElement).toBe(view.dom);
    for (const name of ['aria-activedescendant', 'aria-controls']) {
      expect(view.dom.hasAttribute(name)).toBe(false);
    }
  });

  it('starts at the first match again when the search changes', async () => {
    const { type, press, active } = await open();
    await type('/');
    await press('ArrowDown');
    await press('ArrowDown');
    await type('l');
    expect(active()).toContain('Bullet list');
  });

  it('Enter chooses, and leaving closes, also before the menu is drawn', async () => {
    const { fixture, view, type, press, list } = await open();
    await fixture.whenStable();
    void type('/quote');
    expect(list()).toBe(null);
    await press('Enter');
    expect(view.dom.querySelector('blockquote')).not.toBe(null);
    expect(view.state.doc.textContent).toBe('');

    void type('/');
    view.dom.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(list()).toBe(null);
    expect(view.state.doc.textContent).toBe('/');
  });

  it('Esc closes it and keeps the text, and other keys still type', async () => {
    const { view, type, press, list } = await open();
    await type('/he');
    expect(await press('a')).toBe(false);
    expect(await press('Escape')).toBe(true);
    expect(list()).toBe(null);
    expect(view.state.doc.textContent).toBe('/he');
    await type('a');
    expect(list()).toBe(null);
  });

  it('a click chooses, and a press does not take the focus', async () => {
    const { fixture, view, type, options } = await open();
    await type('/quote');
    const down = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    options()[0].dispatchEvent(down);
    expect(down.defaultPrevented).toBe(true);
    options()[0].click();
    await fixture.whenStable();
    expect(view.dom.querySelector('blockquote')).not.toBe(null);
  });

  it('closes when the focus leaves, and in a document that is only read', async () => {
    const { fixture, view, type, readOnly, list } = await open();
    await type('/');
    view.dom.dispatchEvent(new FocusEvent('blur'));
    await fixture.whenStable();
    expect(list()).toBe(null);
    await type(' /');
    expect(list()).not.toBe(null);
    readOnly.set(true);
    await fixture.whenStable();
    expect(list()).toBe(null);
  });

  it('opens below the text, above it near the bottom, and inside the window', async () => {
    const below = await open(100);
    await below.type('/');
    expect(below.list()!.style.top).toBe('124px');
    expect(parseFloat(below.list()!.style.left)).toBe(innerWidth - 308);
    TestBed.resetTestingModule();
    const above = await open(innerHeight - 60);
    await above.type('/');
    expect(above.list()!.style.top).toBe('');
    expect(above.list()!.style.bottom).toBe('64px');
  });
});
