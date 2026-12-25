import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createSetup,
  DEFAULT_EXTENSIONS,
  EditorService,
  toggleCodeBlock,
} from '@nib0-ui/editor/core';
import { AllSelection, EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { FloatingMenu } from './floating-menu';

// The simulated browser has no layout: every character is 10 px wide, every line 20 px high.
describe('FloatingMenu', () => {
  let touch = false;
  const cleanups: (() => void)[] = [];
  beforeEach(() => {
    touch = false;
    vi.stubGlobal('matchMedia', () => ({ matches: touch }));
  });
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    vi.unstubAllGlobals();
  });

  async function open(top = 300) {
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
    view.coordsAtPos = (pos) => ({
      left: 100 + pos * 10,
      right: 100 + pos * 10,
      top,
      bottom: top + 20,
    });
    service.use(made.keys());
    cleanups.push(() => (view.destroy(), text.remove()));

    const fixture = TestBed.createComponent(FloatingMenu);
    const host = fixture.nativeElement as HTMLElement;
    Object.defineProperties(host, { offsetWidth: { value: 60 }, offsetHeight: { value: 40 } });
    fixture.componentRef.setInput('service', service);
    document.body.append(host);
    await fixture.whenStable();

    view.dispatch(view.state.tr.insertText('Some words here'));
    view.focus();
    const wait = async (ms = 200) => {
      await fixture.whenStable();
      await new Promise((resolve) => setTimeout(resolve, ms));
      await fixture.whenStable();
    };
    const select = async (from: number, to: number, ms?: number) => {
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
      await wait(ms);
    };
    const shown = () => host.classList.contains('shown');
    return { view, host, readOnly, wait, select, shown };
  }

  it('appears above the middle of the text once the selection has settled', async () => {
    const { host, select, shown } = await open();
    await select(1, 5, 50);
    expect(shown()).toBe(false);
    await select(1, 11);
    expect(shown()).toBe(true);
    // The text runs from 110 to 210. 8 px stay free above it.
    expect([host.style.left, host.style.top]).toEqual(['130px', '252px']);
    expect(host.querySelectorAll('button').length).toBe(8);
    expect(host.querySelector('[role="toolbar"]')?.getAttribute('aria-label')).toBe(
      'Selected text',
    );
  });

  it('goes below the text when there is no room above', async () => {
    const { host, select } = await open(30);
    await select(1, 11);
    expect(host.style.top).toBe('58px');
  });

  it('is not shown while the text is out of sight', async () => {
    const { select, shown } = await open(-100);
    await select(1, 11);
    expect(shown()).toBe(false);
  });

  it('appears for the whole document, but not without text', async () => {
    const { view, wait, shown } = await open();
    const all = () => view.dispatch(view.state.tr.setSelection(new AllSelection(view.state.doc)));
    all();
    await wait();
    expect(shown()).toBe(true);
    view.dispatch(view.state.tr.delete(1, 16));
    all();
    await wait();
    expect(shown()).toBe(false);
  });

  it('is not shown for code, which has no formats', async () => {
    const { view, select, shown } = await open();
    toggleCodeBlock(view.state, view.dispatch, view);
    await select(1, 5);
    expect(shown()).toBe(false);
    toggleCodeBlock(view.state, view.dispatch, view);
    await select(1, 6);
    expect(shown()).toBe(true);
  });

  it('stays while the text is formatted, and goes when something is typed', async () => {
    const { view, host, wait, select, shown } = await open();
    await select(1, 5);
    host.querySelector<HTMLElement>('[aria-label="Bold"]')!.click();
    await wait(0);
    expect(view.dom.querySelector('strong')?.textContent).toBe('Some');
    expect(shown()).toBe(true);
    view.dispatch(view.state.tr.insertText('x'));
    await wait(0);
    expect(shown()).toBe(false);
  });

  it('waits until the mouse button is released', async () => {
    const { view, wait, select, shown } = await open();
    view.dom.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await select(1, 5);
    expect(shown()).toBe(false);
    window.dispatchEvent(new Event('pointerup'));
    await wait();
    expect(shown()).toBe(true);
  });

  it('closes with Esc until something else is selected', async () => {
    const { view, wait, select, shown } = await open();
    await select(1, 5);
    view.dom.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    await wait();
    expect(shown()).toBe(false);
    // Scrolling and coming back to the window would show it again otherwise.
    window.dispatchEvent(new Event('scroll'));
    view.dom.blur();
    view.focus();
    await wait();
    expect(shown()).toBe(false);
    await select(1, 6);
    expect(shown()).toBe(true);
  });

  it('goes when the focus leaves, but not when it moves into the menu', async () => {
    const { view, host, wait, select, shown } = await open();
    await select(1, 5);
    host.querySelector('button')!.focus();
    await wait(0);
    expect(shown()).toBe(true);
    view.focus();
    view.dom.blur();
    await wait();
    expect(shown()).toBe(false);
  });

  it('is not shown on touch screens or while the editor is read-only', async () => {
    const { readOnly, wait, select, shown } = await open();
    touch = true;
    await select(1, 5);
    expect(shown()).toBe(false);
    touch = false;
    await select(1, 6);
    expect(shown()).toBe(true);
    readOnly.set(true);
    await wait();
    expect(shown()).toBe(false);
    readOnly.set(false);
    await wait();
    expect(shown()).toBe(true);
  });
});
