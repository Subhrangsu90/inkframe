import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  bold,
  createExtension,
  createSetup,
  DEFAULT_EXTENSIONS,
  EditorService,
} from '@nib0-ui/editor/core';
import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { Toolbar } from './toolbar';

describe('Toolbar', () => {
  // The simulated browser has no layout, and undo scrolls to the cursor.
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
  });

  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  async function open(extensions = DEFAULT_EXTENSIONS) {
    const service = TestBed.configureTestingModule({ providers: [EditorService] }).inject(
      EditorService,
    );
    const readOnly = signal(false);
    const { schema, plugins, made } = createSetup(extensions);
    const text = document.body.appendChild(document.createElement('div'));
    const view = new EditorView(text, {
      state: EditorState.create({ schema, plugins: [...plugins] }),
      plugins: [service.connect(readOnly)],
    });
    service.use(made.keys());
    cleanups.push(() => (view.destroy(), text.remove()));

    const fixture = TestBed.createComponent(Toolbar);
    fixture.componentRef.setInput('service', service);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    await fixture.whenStable();
    const buttons = () => [...host.querySelectorAll('button')];
    const button = (label: string) =>
      buttons().find((button) => button.getAttribute('aria-label') === label)!;
    const run = async (command: Command) => {
      service.run(command);
      await fixture.whenStable();
    };
    const click = async (label: string, detail = 1) => {
      button(label).dispatchEvent(new MouseEvent('click', { detail, bubbles: true }));
      await fixture.whenStable();
    };
    const html = () => view.dom.innerHTML;
    return { fixture, host, view, service, readOnly, buttons, button, run, click, html };
  }
  const labels = (buttons: HTMLElement[]) => buttons.map((b) => b.getAttribute('aria-label'));
  const write =
    (text: string): Command =>
    (state, dispatch) => {
      dispatch?.(state.tr.insertText(text));
      return true;
    };
  const select =
    (from: number, to: number): Command =>
    (state, dispatch) => {
      dispatch?.(state.tr.setSelection(TextSelection.create(state.doc, from, to)));
      return true;
    };
  const marks = ['Bold', 'Italic', 'Underline', 'Strikethrough', 'Inline code'];
  const lists = ['Bullet list', 'Numbered list', 'Task list'];
  const all = ['Undo', 'Redo', 'Style', ...marks, 'Quote', ...lists, 'Divider'];

  it('shows the buttons of the extensions, grouped, with their shortcuts', async () => {
    const { host, buttons, button } = await open();
    expect(labels(buttons())).toEqual(all);
    expect(host.querySelectorAll('[role="separator"]').length).toBe(5);
    expect(button('Strikethrough').title).toBe('Strikethrough (Ctrl+Shift+S)');
    expect(button('Bold').getAttribute('aria-keyshortcuts')).toBe('Control+B');
    expect(button('Undo').hasAttribute('aria-pressed')).toBe(false);
  });

  it('follows the list of extensions, and is empty without an editor', async () => {
    const { fixture, service, buttons } = await open();
    const date = createExtension({
      name: 'date',
      toolbar: [
        { name: 'date', label: 'Date', icon: 'M0 0', group: 'history', command: write('x') },
      ],
    });
    service.use([bold, date]);
    await fixture.whenStable();
    expect(labels(buttons())).toEqual(['Date', 'Bold']);
    expect(buttons()[0].title).toBe('Date');
    fixture.componentRef.setInput('service', null);
    await fixture.whenStable();
    expect(buttons()).toEqual([]);
  });

  it('formats the selected text, and shows which formats it has', async () => {
    const { button, run, click, html } = await open();
    await run(write('one two'));
    await run(select(1, 4));
    expect(button('Bold').getAttribute('aria-pressed')).toBe('false');
    await click('Bold');
    expect(html()).toBe('<p><strong>one</strong> two</p>');
    expect(button('Bold').getAttribute('aria-pressed')).toBe('true');
    expect(button('Italic').getAttribute('aria-pressed')).toBe('false');
    await run(select(1, 8));
    expect(button('Bold').getAttribute('aria-pressed')).toBe('false');
    await run(select(1, 5));
    expect(button('Bold').getAttribute('aria-pressed')).toBe('true');
    await click('Bold');
    expect(html()).toBe('<p>one two</p>');
  });

  it('formats what is typed next when nothing is selected', async () => {
    const { button, run, click, html } = await open();
    await click('Italic');
    expect(button('Italic').getAttribute('aria-pressed')).toBe('true');
    await run(write('a'));
    expect(html()).toBe('<p><em>a</em></p>');
  });

  it('undoes and redoes, and shows when there is something to do', async () => {
    const { buttons, button, run, click, html } = await open();
    const off = (label: string) => button(label).getAttribute('aria-disabled') === 'true';
    expect(labels(buttons())).toEqual(all);
    expect([off('Undo'), off('Redo')]).toEqual([true, true]);
    await run(write('a'));
    expect(html()).toBe('<p>a</p>');
    // Looking whether undo applies must not undo anything.
    expect([off('Undo'), off('Redo')]).toEqual([false, true]);
    await click('Undo');
    expect(html()).not.toContain('a</p>');
    expect([off('Undo'), off('Redo')]).toEqual([true, false]);
    await click('Redo');
    expect(html()).toBe('<p>a</p>');
    expect([off('Undo'), off('Redo')]).toEqual([false, true]);
  });

  it('changes nothing while the editor is read-only', async () => {
    const { fixture, readOnly, buttons, run, click, html } = await open();
    await run(write('a'));
    await run(select(1, 2));
    readOnly.set(true);
    await fixture.whenStable();
    expect(buttons().map((b) => b.getAttribute('aria-disabled'))).toEqual(all.map(() => 'true'));
    await click('Bold');
    await click('Undo');
    expect(html()).toBe('<p>a</p>');
  });

  it('is one Tab stop, and the arrow keys move between the buttons', async () => {
    const { fixture, buttons, button } = await open();
    const stops = () => labels(buttons().filter((b) => b.tabIndex === 0));
    const press = async (key: string) => {
      document.activeElement!.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
      await fixture.whenStable();
      return document.activeElement!.getAttribute('aria-label');
    };
    expect(stops()).toEqual(['Undo']);
    button('Undo').focus();
    expect(await press('ArrowRight')).toBe('Redo');
    expect(await press('End')).toBe('Divider');
    expect(await press('ArrowRight')).toBe('Undo');
    expect(await press('ArrowLeft')).toBe('Divider');
    expect(await press('Home')).toBe('Undo');
    await press('ArrowRight');
    await press('ArrowRight');
    expect(stops()).toEqual(['Style']);
    expect(await press('ArrowRight')).toBe('Bold');
  });

  it('gives the focus to the text after a click, and keeps it after a key press', async () => {
    const { view, button, click } = await open();
    const press = new MouseEvent('mousedown', { bubbles: true, cancelable: true });
    button('Bold').dispatchEvent(press);
    expect(press.defaultPrevented).toBe(true);
    button('Bold').focus();
    await click('Bold', 0);
    expect(document.activeElement).toBe(button('Bold'));
    await click('Bold');
    expect(document.activeElement).toBe(view.dom);
  });

  describe('the style list', () => {
    async function openList() {
      const editor = await open();
      const { host, button, click, fixture } = editor;
      const style = button('Style');
      const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
      const named = (label: string) => options().find((o) => o.textContent!.includes(label))!;
      const key = async (name: string, target: Element = document.activeElement!) => {
        const event = new KeyboardEvent('keydown', { key: name, bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        await fixture.whenStable();
        return event.defaultPrevented;
      };
      const pick = async (label: string) => {
        named(label).dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
        await fixture.whenStable();
      };
      const highlighted = () =>
        document.getElementById(style.getAttribute('aria-activedescendant')!)?.textContent;
      const isOpen = () => style.getAttribute('aria-expanded') === 'true';
      await click('Style');
      return { ...editor, style, options, named, key, pick, highlighted, isOpen };
    }

    it('shows the style of the text, and changes it', async () => {
      const { view, style, options, named, pick, click, html, isOpen } = await openList();
      expect(isOpen()).toBe(true);
      expect(style.textContent).toContain('Normal');
      expect(options().length).toBe(7);
      expect(named('Normal').getAttribute('aria-selected')).toBe('true');
      expect(named('Heading 2').textContent).toContain('Ctrl+Alt+2');
      await pick('Heading 2');
      expect(isOpen()).toBe(false);
      expect(html()).toContain('<h2>');
      expect(style.textContent).toContain('Heading 2');
      expect(document.activeElement).toBe(view.dom);
      await click('Style');
      expect(named('Heading 2').getAttribute('aria-selected')).toBe('true');
      await click('Style');
      expect(isOpen()).toBe(false);
    });

    it('works with the keys alone, and keeps the focus', async () => {
      const { style, key, click, highlighted, isOpen, html } = await openList();
      await key('Escape');
      expect(isOpen()).toBe(false);
      style.focus();
      expect(await key('ArrowDown')).toBe(true);
      expect(isOpen()).toBe(true);
      expect(highlighted()).toContain('Normal');
      await key('ArrowUp');
      expect(highlighted()).toContain('Normal');
      await key('ArrowDown');
      expect(highlighted()).toContain('Heading 1');
      await key('End');
      await key('ArrowDown');
      expect(highlighted()).toContain('Heading 6');
      // The browser turns Enter on a button into a click without a count.
      expect(await key('Enter')).toBe(false);
      await click('Style', 0);
      expect(html()).toContain('<h6>');
      expect(isOpen()).toBe(false);
      expect(document.activeElement).toBe(style);
    });

    it('takes the arrow keys and Enter while the focus is in the text', async () => {
      const { view, key, isOpen, html } = await openList();
      view.focus();
      expect(await key('ArrowDown', view.dom)).toBe(true);
      await key('Enter', view.dom);
      expect(html()).toContain('<h1>');
      expect(html()).not.toContain('<p>');
      expect(isOpen()).toBe(false);
    });

    it('closes without a change on another key, a press elsewhere, or a resize', async () => {
      const { fixture, key, click, isOpen, html } = await openList();
      const before = html();
      for (const close of [
        () => key('a', document.body),
        () => key('Tab', document.body),
        () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
        () => window.dispatchEvent(new Event('resize')),
      ]) {
        if (!isOpen()) await click('Style');
        expect(isOpen()).toBe(true);
        await close();
        await fixture.whenStable();
        expect(isOpen()).toBe(false);
      }
      expect(html()).toBe(before);
    });

    it('does not open while the editor is read-only', async () => {
      const { fixture, readOnly, style, click, isOpen } = await openList();
      await click('Style');
      readOnly.set(true);
      await fixture.whenStable();
      expect(style.getAttribute('aria-disabled')).toBe('true');
      await click('Style');
      expect(isOpen()).toBe(false);
    });
  });
});
