import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createSetup,
  DEFAULT_EXTENSIONS,
  editLink,
  EditorService,
  setLink,
} from '@nib0-ui/editor/core';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { LinkMenu } from './link-menu';

describe('LinkMenu', () => {
  // The simulated browser has no layout.
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
  });

  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  async function open(text = 'one two') {
    const service = TestBed.configureTestingModule({ providers: [EditorService] }).inject(
      EditorService,
    );
    const readOnly = signal(false);
    const { schema, plugins, made } = createSetup(DEFAULT_EXTENSIONS);
    const place = document.body.appendChild(document.createElement('div'));
    const state = EditorState.create({ schema, plugins: [...plugins] });
    const view = new EditorView(place, {
      state: state.apply(text ? state.tr.insertText(text) : state.tr),
      plugins: [service.connect(readOnly)],
    });
    service.use(made.keys());
    cleanups.push(() => (view.destroy(), place.remove()));
    const fixture = TestBed.createComponent(LinkMenu);
    fixture.componentRef.setInput('service', service);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    const stable = () => fixture.whenStable();
    const select = async (from: number, to = from) => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
      await stable();
    };
    const run = async (command: Parameters<EditorService['run']>[0]) => {
      service.run(command);
      await stable();
    };
    const field = () => host.querySelector('input');
    const save = async (address: string) => {
      field()!.value = address;
      host.querySelector('form')!.requestSubmit();
      await stable();
    };
    const button = (label: string) =>
      host.querySelector<HTMLElement>(`[aria-label="${label}"], [title="${label}"]`);
    const card = () => host.querySelector('[role="group"]');
    view.focus();
    await stable();
    return { host, view, service, readOnly, select, run, field, save, button, card, stable };
  }
  const hrefs = (view: EditorView) =>
    [...view.dom.querySelectorAll('a')].map((a) => [a.textContent, a.getAttribute('href')]);

  it('asks for the address and makes the selected text a link', async () => {
    const { view, select, run, field, save } = await open();
    await select(1, 4);
    expect(field()).toBe(null);
    await run(editLink);
    expect(document.activeElement).toBe(field());
    await save('example.com');
    expect(hrefs(view)).toEqual([['one', 'https://example.com']]);
    expect(field()).toBe(null);
    expect(document.activeElement).toBe(view.dom);
  });

  it('says what is wrong with an address, and changes nothing', async () => {
    const { host, view, select, run, field, save } = await open();
    await select(1, 4);
    await run(editLink);
    await save('javascript:alert(1)');
    const problem = host.querySelector('[role="alert"]')!;
    expect(problem.textContent).toContain('Enter a web or email address');
    expect(field()!.getAttribute('aria-describedby')).toBe(problem.id);
    expect(document.activeElement).toBe(field());
    expect(hrefs(view)).toEqual([]);
  });

  it('shows the link at the cursor, and changes or removes it', async () => {
    const { view, select, run, field, save, button, card, stable } = await open();
    await select(1, 4);
    await run(setLink('https://a.example'));
    await select(2);
    expect(card()!.querySelector('a')!.getAttribute('href')).toBe('https://a.example');
    button('Change link')!.click();
    await stable();
    expect(field()!.value).toBe('https://a.example');
    await save('b.example');
    expect(hrefs(view)).toEqual([['one', 'https://b.example']]);
    button('Remove link')!.click();
    await stable();
    expect(hrefs(view)).toEqual([]);
    expect(card()).toBe(null);
  });

  it('removes a link whose address is emptied', async () => {
    const { view, select, run, save } = await open();
    await select(1, 4);
    await run(setLink('https://a.example'));
    await run(editLink);
    await save('');
    expect(hrefs(view)).toEqual([]);
  });

  it('closes with Esc, and stays closed until the cursor is at another link', async () => {
    const { view, select, run, field, card, stable } = await open();
    const escape = async (target: Element) => {
      target.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
      await stable();
    };
    await select(1, 4);
    await run(editLink);
    await escape(field()!);
    expect(field()).toBe(null);
    expect(document.activeElement).toBe(view.dom);
    await run(setLink('https://a.example'));
    await select(2);
    expect(card()).not.toBe(null);
    await escape(view.dom);
    expect(card()).toBe(null);
    await select(3);
    expect(card()).toBe(null);
    await select(7);
    await select(2);
    expect(card()).not.toBe(null);
  });

  it('closes when the person presses elsewhere, not when the window loses the focus', async () => {
    const { select, run, field, stable } = await open();
    await select(1, 4);
    await run(editLink);
    field()!.dispatchEvent(new FocusEvent('focusout', { bubbles: true }));
    await stable();
    expect(field()).not.toBe(null);
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await stable();
    expect(field()).toBe(null);
  });

  it('is not there while the editor is read-only', async () => {
    const { readOnly, select, run, card, stable } = await open();
    await select(1, 4);
    await run(setLink('https://a.example'));
    await select(2);
    readOnly.set(true);
    await stable();
    expect(card()).toBe(null);
  });
});
