import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createSetup,
  DEFAULT_EXTENSIONS,
  EditorService,
  insertTable,
  toggleHeaderRow,
} from '@nib0-ui/editor/core';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { TableTools } from './table-tools';

describe('TableTools', () => {
  let isCompact = false;
  // The simulated browser has no layout. Everything is at the same place, in sight.
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    vi.stubGlobal('matchMedia', () => ({ matches: isCompact }));
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(100, 100, 300, 300),
    );
  });
  afterAll(() => {
    vi.unstubAllGlobals();
    vi.restoreAllMocks();
  });

  const cleanups: (() => void)[] = [];
  afterEach(() => {
    isCompact = false;
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  async function open() {
    const service = TestBed.configureTestingModule({ providers: [EditorService] }).inject(
      EditorService,
    );
    const readOnly = signal(false);
    const { schema, plugins, made } = createSetup(DEFAULT_EXTENSIONS);
    const place = document.body.appendChild(document.createElement('div'));
    const view = new EditorView(place, {
      state: EditorState.create({ schema, plugins: [...plugins] }),
      plugins: [service.connect(readOnly)],
    });
    service.use(made.keys());
    service.run(insertTable);
    cleanups.push(() => (view.destroy(), place.remove()));
    const fixture = TestBed.createComponent(TableTools);
    fixture.componentRef.setInput('service', service);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    cleanups.push(() => host.remove());
    const stable = async () => {
      await fixture.whenStable();
      await new Promise((done) => requestAnimationFrame(done));
      await fixture.whenStable();
    };
    const handles = () =>
      [...host.querySelectorAll('.handle')].map((handle) => handle.getAttribute('data-part'));
    const handle = (part: string) => host.querySelector<HTMLElement>(`[data-part="${part}"]`)!;
    const items = () =>
      [...host.querySelectorAll('[role="menu"] > button')].map((item) => item.textContent!.trim());
    const item = (name: string) =>
      [...host.querySelectorAll<HTMLElement>('[role="menu"] > button')].find(
        (one) => one.textContent!.trim() === name,
      )!;
    const press = async (target: Element, key: string, shiftKey = false) => {
      const event = new KeyboardEvent('keydown', {
        key,
        shiftKey,
        bubbles: true,
        cancelable: true,
      });
      target.dispatchEvent(event);
      await stable();
      return event;
    };
    const click = async (target: HTMLElement, detail = 1) => {
      target.dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
      await stable();
    };
    const move = async (target: Element, clientX = 200, clientY = 200) => {
      const event = new MouseEvent('pointermove', { bubbles: true, clientX, clientY });
      Object.defineProperty(event, 'pointerType', { value: 'mouse' });
      target.dispatchEvent(event);
      await stable();
    };
    const size = () => {
      const rows = [...view.dom.querySelectorAll('tr')];
      return [rows.length, rows[0]?.children.length];
    };
    const leave = async () => {
      const end = view.state.doc.content.size - 1;
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, end)));
      await stable();
    };
    view.focus();
    await stable();
    return {
      ...{ host, view, service, readOnly, handles, handle, items, item },
      ...{ press, click, move, size, leave, stable },
    };
  }
  const selected = (view: EditorView) => view.dom.querySelectorAll('.selectedCell').length;

  it('has handles for the cell with the cursor, and none elsewhere', async () => {
    const { handles, leave, move, view } = await open();
    expect(handles()).toEqual(['column', 'row', 'table']);
    await leave();
    expect(handles()).toEqual([]);
    await move(view.dom.querySelector('td')!);
    expect(handles()).toHaveLength(3);
    // On the way to a handle, and then away.
    await move(document.body, 80, 200);
    expect(handles()).toHaveLength(3);
    await move(document.body, 20, 200);
    expect(handles()).toEqual([]);
  });

  it('has no handles when the document can only be read', async () => {
    const { handles, readOnly, stable, move, view } = await open();
    readOnly.set(true);
    await stable();
    await move(view.dom.querySelector('td')!);
    expect(handles()).toEqual([]);
  });

  it('selects the column and changes it from the menu', async () => {
    const { view, click, handle, items, item, size } = await open();
    await click(handle('column'));
    expect(selected(view)).toBe(3);
    expect(handle('column').getAttribute('aria-expanded')).toBe('true');
    expect(items()).toEqual([
      'Insert column left',
      'Insert column right',
      'Make column wider',
      'Make column narrower',
      'Delete column',
    ]);
    expect(document.activeElement).toBe(item('Insert column left'));
    await click(item('Insert column right'));
    expect(size()).toEqual([3, 4]);
    expect(items()).toEqual([]);
    expect(document.activeElement).toBe(view.dom);
  });

  it('works on the cell under the mouse, not the one with the cursor', async () => {
    const { view, move, click, handle, item } = await open();
    const last = [...view.dom.querySelectorAll('tr')].at(-1)!;
    await move(last.children[0]);
    await click(handle('row'));
    expect(last.querySelectorAll('.selectedCell')).toHaveLength(3);
    await click(item('Delete row'));
    expect(last.isConnected).toBe(false);
  });

  it('says how many rows go', async () => {
    const { view, click, handle, items, service, stable, size, item } = await open();
    await click(handle('table'));
    expect(items()).toEqual(['Header row', 'Add text above', 'Add text below', 'Delete table']);
    await click(item('Header row'));
    expect(view.dom.querySelectorAll('th')).toHaveLength(0);
    service.run(toggleHeaderRow);
    await stable();
    isCompact = true;
    window.dispatchEvent(new Event('resize'));
    await stable();
    await click(handle('all'));
    expect(items()).toContain('Delete 3 rows');
    expect(items()).toContain('Delete 3 columns');
    await click(item('Delete table'));
    expect(size()).toEqual([0, undefined]);
  });

  it('on a phone one handle has everything, and selects nothing', async () => {
    isCompact = true;
    const { view, handles, click, handle, items } = await open();
    expect(handles()).toEqual(['all']);
    await click(handle('all'));
    expect(items()).toHaveLength(12);
    expect(selected(view)).toBe(0);
  });

  it('Esc and then Tab goes to the handles, and Tab from the last one back', async () => {
    const { view, press, handle } = await open();
    await press(view.dom, 'Escape');
    expect((await press(view.dom, 'Tab')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(handle('column'));
    await press(handle('column'), 'Tab');
    await press(handle('row'), 'Tab');
    expect(document.activeElement).toBe(handle('table'));
    await press(handle('table'), 'Tab', true);
    expect(document.activeElement).toBe(handle('row'));
    await press(handle('row'), 'Tab');
    await press(handle('table'), 'Tab');
    expect(document.activeElement).toBe(view.dom);
  });

  it('Tab without Esc goes to the next cell', async () => {
    const { view, press } = await open();
    const before = view.state.selection.from;
    await press(view.dom, 'Tab');
    expect(document.activeElement).toBe(view.dom);
    expect(view.state.selection.from).toBeGreaterThan(before);
  });

  it('the menu goes round with the arrow keys, and Esc closes it', async () => {
    const { view, press, click, handle, item, items } = await open();
    handle('row').focus();
    await click(handle('row'), 0);
    await press(document.activeElement!, 'ArrowUp');
    expect(document.activeElement).toBe(item('Delete row'));
    await press(document.activeElement!, 'ArrowDown');
    expect(document.activeElement).toBe(item('Insert row above'));
    await press(document.activeElement!, 'Escape');
    expect(items()).toEqual([]);
    expect(document.activeElement).toBe(handle('row'));
    await click(handle('row'));
    await press(document.activeElement!, 'Escape');
    expect(document.activeElement).toBe(view.dom);
  });
});
