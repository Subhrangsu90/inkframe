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
  const marks = [
    ...['Bold', 'Italic', 'Underline', 'Strikethrough', 'Inline code', 'Text color', 'Highlight'],
    ...['Small text', 'Subscript', 'Superscript', 'Clear formatting'],
  ];
  const lists = ['Bullet list', 'Numbered list', 'Task list'];
  const fonts = ['Font', 'Smaller text', 'Larger text'];
  const paragraph = ['Alignment', 'Line spacing', 'Decrease indent', 'Increase indent', 'Quote'];
  const blocks = [
    ...paragraph,
    ...lists,
    'Link',
    'Divider',
    'Code block',
    'Callout',
    'Table',
    'Cell color',
    'Find and replace',
  ];
  const all = ['Undo', 'Redo', 'Style', ...fonts, ...marks, ...blocks];

  it('shows the buttons of the extensions, grouped, with their shortcuts', async () => {
    const { host, buttons, button } = await open();
    expect(labels(buttons())).toEqual(all);
    expect(host.querySelectorAll('[role="separator"]').length).toBe(9);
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
    expect(await press('End')).toBe('Find and replace');
    expect(await press('ArrowRight')).toBe('Undo');
    expect(await press('ArrowLeft')).toBe('Find and replace');
    expect(await press('Home')).toBe('Undo');
    await press('ArrowRight');
    await press('ArrowRight');
    expect(stops()).toEqual(['Style']);
    expect(await press('ArrowRight')).toBe('Font');
    await press('ArrowRight');
    // The size is a field, and the arrow keys pass it like a button.
    expect(await press('ArrowRight')).toBe('Font size in points');
    expect(await press('ArrowRight')).toBe('Larger text');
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

  describe('"More tools"', () => {
    /** The simulated browser has no layout: here every button is 32 pixels, and so is a line. */
    async function openNarrow(width: number) {
      const row = (element: Element) =>
        element.matches('.row > *') ? [...element.parentElement!.children].indexOf(element) : -1;
      const rect = vi
        .spyOn(Element.prototype, 'getBoundingClientRect')
        .mockImplementation(function (this: Element) {
          return new DOMRect(Math.max(0, row(this)) * 32, 0, row(this) < 0 ? 0 : 32, 32);
        });
      const size = vi.spyOn(Element.prototype, 'clientWidth', 'get').mockReturnValue(width);
      cleanups.push(() => (rect.mockRestore(), size.mockRestore()));

      const editor = await open();
      const { fixture, host, button, click } = editor;
      const inRow = () =>
        labels(
          [...host.querySelectorAll<HTMLElement>('.row button')].filter((b) => !b.closest('.out')),
        );
      const panel = () => host.querySelector<HTMLElement>('.panel');
      const inPanel = () => labels([...(panel()?.querySelectorAll('button') ?? [])]);
      const key = async (key: string, target: Element = document.activeElement!) => {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        target.dispatchEvent(event);
        await fixture.whenStable();
        return document.activeElement?.getAttribute('aria-label');
      };
      const toggle = (detail = 1) => click('More tools', detail);
      const isOpen = () => button('More tools').getAttribute('aria-expanded') === 'true';
      return { ...editor, inRow, panel, inPanel, key, toggle, isOpen };
    }

    it('is not there while everything fits', async () => {
      expect((await openNarrow(5000)).button('More tools')).toBeUndefined();
    });

    it('takes what does not fit, from the right', async () => {
      const { inRow, inPanel, toggle } = await openNarrow(1010);
      const shown = inRow();
      expect(shown.length).toBeGreaterThan(10);
      expect(shown.length).toBeLessThan(all.length);
      expect(shown).toEqual(all.slice(0, shown.length));
      await toggle();
      expect(inPanel()).toEqual(all.slice(shown.length));
    });

    it('stays open while its tools are used with the mouse, and closes when typing goes on', async () => {
      const { view, host, panel, toggle, isOpen, key, html, fixture } = await openNarrow(900);
      await toggle();
      expect(document.activeElement).not.toBe(host.querySelector('.panel button'));
      const indent = panel()!.querySelector<HTMLElement>('[aria-label="Increase indent"]')!;
      for (let i = 0; i < 2; i++) {
        indent.dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
        await fixture.whenStable();
      }
      expect(html()).toContain('data-indent="72"');
      expect(isOpen()).toBe(true);
      expect(document.activeElement).toBe(view.dom);
      await key('a', view.dom);
      expect(isOpen()).toBe(false);
    });

    it('works with the keyboard alone', async () => {
      const { button, buttons, inRow, inPanel, key, toggle, isOpen } = await openNarrow(1010);
      button('Undo').focus();
      expect(await key('End')).toBe('More tools');
      expect(await key('ArrowLeft')).toBe(inRow().at(-1));
      expect(await key('ArrowRight')).toBe('More tools');
      await toggle(0);
      const tools = inPanel();
      expect(document.activeElement!.getAttribute('aria-label')).toBe(tools[0]);
      // The arrow keys stay among the tools in here.
      expect(await key('ArrowLeft')).toBe(tools.at(-1));
      expect(await key('ArrowRight')).toBe(tools[0]);
      expect(buttons().filter((b) => b.tabIndex === 0)).toEqual([button('More tools')]);
      expect(await key('Escape')).toBe('More tools');
      expect(isOpen()).toBe(false);
      await toggle(0);
      await key('Tab');
      expect(isOpen()).toBe(false);
    });

    it('has the focus before the next key can arrive', async () => {
      const { button, panel } = await openNarrow(900);
      button('More tools').focus();
      button('More tools').dispatchEvent(new MouseEvent('click', { detail: 0, bubbles: true }));
      expect(panel()!.contains(document.activeElement)).toBe(true);
    });

    it('Esc closes a list in it first', async () => {
      const { panel, key, toggle, isOpen, fixture } = await openNarrow(700);
      await toggle(0);
      const align = panel()!.querySelector<HTMLElement>('[aria-label="Alignment"]')!;
      align.focus();
      await key('ArrowDown');
      expect(align.getAttribute('aria-expanded')).toBe('true');
      await key('Escape');
      await fixture.whenStable();
      expect(align.getAttribute('aria-expanded')).toBe('false');
      expect(isOpen()).toBe(true);
      await key('Escape');
      expect(isOpen()).toBe(false);
    });

    it('closes on a press or the focus elsewhere', async () => {
      const { fixture, toggle, isOpen } = await openNarrow(900);
      const field = document.body.appendChild(document.createElement('input'));
      cleanups.push(() => field.remove());
      for (const leave of [
        () => document.body.dispatchEvent(new Event('pointerdown', { bubbles: true })),
        () => field.focus(),
      ]) {
        await toggle();
        expect(isOpen()).toBe(true);
        leave();
        await fixture.whenStable();
        expect(isOpen()).toBe(false);
      }
    });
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

  describe('the color lists', () => {
    async function openColors(label: string) {
      const editor = await open();
      const { host, run, click, fixture, button } = editor;
      await run(write('one'));
      await run(select(1, 4));
      await click(label);
      const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
      const name = (option?: HTMLElement | null) =>
        option?.getAttribute('aria-label') ?? option?.textContent?.trim();
      const at = () =>
        name(document.getElementById(button(label).getAttribute('aria-activedescendant')!));
      const key = async (key: string) => {
        document.body.dispatchEvent(new KeyboardEvent('keydown', { key, bubbles: true }));
        await fixture.whenStable();
        return at();
      };
      return { ...editor, options, name, at, key };
    }

    it('gives every color a name, and marks the current one', async () => {
      const { options, name, html, click, fixture, button } = await openColors('Text color');
      expect(options().length).toBe(21);
      const names = options().map(name);
      expect(names.slice(0, 7)).toEqual([
        ...['Automatic', 'Gray', 'Red', 'Orange', 'Brown', 'Olive', 'Dark gray'],
      ]);
      expect(new Set(names).size).toBe(21);
      options()[2].dispatchEvent(new MouseEvent('click', { detail: 1, bubbles: true }));
      await fixture.whenStable();
      expect(html()).toBe('<p><span data-color="red">one</span></p>');
      expect(button('Text color').textContent).toContain('Red');
      await click('Text color');
      const selected = options().filter((o) => o.getAttribute('aria-selected') === 'true');
      expect(selected.map(name)).toEqual(['Red']);
    });

    it('moves through the rows with the arrow keys', async () => {
      const { at, key, html, button } = await openColors('Text color');
      expect(at()).toBe('Automatic');
      expect(await key('ArrowDown')).toBe('Gray');
      expect(await key('ArrowRight')).toBe('Red');
      expect(await key('ArrowDown')).toBe('Dark red');
      expect(await key('ArrowDown')).toBe('Teal');
      expect(await key('ArrowDown')).toBe('Dark teal');
      expect(await key('ArrowDown')).toBe('Dark teal');
      expect(await key('ArrowUp')).toBe('Teal');
      expect(await key('ArrowLeft')).toBe('Green');
      await key('Enter');
      expect(html()).toBe('<p><span data-color="green">one</span></p>');
      expect(button('Text color').getAttribute('aria-expanded')).toBe('false');
    });

    it('goes back up to the first row', async () => {
      const { key, button } = await openColors('Highlight');
      expect(button('Highlight').title).toBe('Highlight (Ctrl+Alt+H)');
      await key('ArrowDown');
      await key('ArrowRight');
      expect(await key('ArrowUp')).toBe('No highlight');
    });
  });

  describe('the size field', () => {
    async function openSize() {
      const editor = await open();
      const { host, run, fixture } = editor;
      await run(write('one two'));
      await run(select(1, 4));
      const field = host.querySelector('input')!;
      const options = () => [...host.querySelectorAll<HTMLElement>('[role="option"]')];
      const key = async (key: string) => {
        const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
        field.dispatchEvent(event);
        await fixture.whenStable();
      };
      const type = async (value: string) => {
        field.value = value;
        field.dispatchEvent(new Event('input', { bubbles: true }));
        await key('Enter');
      };
      return { ...editor, field, options, key, type };
    }
    const sized = (size: string) => `<span data-size="${size}" style="font-size: ${size}pt;">`;

    it('shows the size of the text, and nothing when it differs', async () => {
      const { field, type, html, run } = await openSize();
      expect(field.value).toBe('11');
      field.focus();
      await type('14,5');
      expect(html()).toBe(`<p>${sized('14.5')}one</span> two</p>`);
      // With the keyboard the focus stays here.
      expect(document.activeElement).toBe(field);
      await run(select(1, 8));
      expect(field.value).toBe('');
    });

    it('takes the closest size it can, and ignores what is not a number', async () => {
      const { field, type } = await openSize();
      field.focus();
      await type('500');
      expect(field.value).toBe('96');
      await type('big');
      expect(field.value).toBe('96');
    });

    it('keeps the size selected on a click, so typing replaces it', async () => {
      const { field, fixture } = await openSize();
      // What puts the cursor somewhere in Safari.
      const release = () =>
        field.dispatchEvent(new MouseEvent('mouseup', { bubbles: true, cancelable: true }));
      field.focus();
      expect(field.value.slice(field.selectionStart!, field.selectionEnd!)).toBe('11');
      expect(release()).toBe(false);
      // The list is open now. Another click is for a place in the number.
      field.click();
      await fixture.whenStable();
      expect(release()).toBe(true);
    });

    it('opens a list with the mouse, and gives the focus back to the text', async () => {
      const { field, options, fixture, html, view } = await openSize();
      field.dispatchEvent(new Event('pointerdown', { bubbles: true }));
      field.focus();
      field.click();
      await fixture.whenStable();
      expect(field.getAttribute('aria-expanded')).toBe('true');
      const eighteen = options().find((option) => option.textContent!.trim() === '18')!;
      eighteen.click();
      await fixture.whenStable();
      expect(html()).toContain(sized('18'));
      expect(document.activeElement).toBe(view.dom);
      expect(options()).toEqual([]);
    });

    it('chooses with the arrow keys, and leaves without a change on Esc', async () => {
      const { field, key, html, view, options } = await openSize();
      field.focus();
      await key('ArrowDown');
      await key('ArrowDown');
      await key('Enter');
      expect(html()).toContain(sized('12'));
      field.value = '40';
      await key('Escape');
      expect(field.value).toBe('12');
      expect(options()).toEqual([]);
      expect(document.activeElement).toBe(view.dom);
      field.focus();
      field.value = '40';
      field.blur();
      expect(field.value).toBe('12');
      expect(html()).not.toContain('40');
    });
  });
});
