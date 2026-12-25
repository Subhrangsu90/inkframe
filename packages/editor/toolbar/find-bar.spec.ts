import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  createSetup,
  currentMatch,
  DEFAULT_EXTENSIONS,
  EditorService,
  openSearch,
  replaceAllMatches,
} from '@nib0-ui/editor/core';
import { EditorState, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { FindBar } from './find-bar';

describe('FindBar', () => {
  // The simulated browser has no layout.
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    Element.prototype.scrollBy = () => undefined;
  });

  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  async function open(text = 'one two One', isReadOnly = false) {
    const service = TestBed.configureTestingModule({ providers: [EditorService] }).inject(
      EditorService,
    );
    const readOnly = signal(isReadOnly);
    const { schema, plugins, made } = createSetup(DEFAULT_EXTENSIONS);
    const place = document.body.appendChild(document.createElement('div'));
    const state = EditorState.create({ schema, plugins: [...plugins] });
    const start = state.apply(state.tr.insertText(text));
    const view = new EditorView(place, {
      state: start.apply(start.tr.setSelection(TextSelection.atStart(start.doc))),
      plugins: [service.connect(readOnly)],
      editable: () => !readOnly(),
    });
    service.use(made.keys());
    cleanups.push(() => (view.destroy(), place.remove()));
    const fixture = TestBed.createComponent(FindBar);
    fixture.componentRef.setInput('service', service);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    const stable = () => fixture.whenStable();
    const fields = () => [...host.querySelectorAll<HTMLInputElement>('input[type="text"]')];
    const button = (name: string) =>
      [...host.querySelectorAll('button')].find(
        (one) => (one.ariaLabel ?? one.textContent!.trim()) === name,
      );
    const type = async (value: string, field = fields()[0]!) => {
      field.value = value;
      field.dispatchEvent(new Event('input'));
      await stable();
    };
    const press = async (key: string, init: KeyboardEventInit = {}, on: Element = fields()[0]!) => {
      const event = new KeyboardEvent('keydown', {
        key,
        bubbles: true,
        cancelable: true,
        ...init,
      });
      on.dispatchEvent(event);
      await stable();
      return event;
    };
    const click = async (name: string) => {
      button(name)!.click();
      await stable();
    };
    const count = () => host.querySelector('[role="status"]')!.textContent;
    const ask = async (mode: 'find' | 'replace' = 'find') => {
      service.look(openSearch(mode));
      await stable();
    };
    await stable();
    return {
      host,
      view,
      service,
      bar: fixture.componentInstance,
      ...{ stable, fields, button, type, press, click, count, ask },
    };
  }

  it('is closed until it is asked for, and then has the focus', async () => {
    const { host, fields, ask, view, press } = await open();
    expect(host.classList).toContain('closed');
    await ask();
    expect(document.activeElement).toBe(fields()[0]);
    view.focus();
    await ask();
    expect(document.activeElement).toBe(fields()[0]);
    await press('Escape');
    expect(fields()).toEqual([]);
    expect(document.activeElement).toBe(view.dom);
  });

  it('counts the matches while people type, and goes through them', async () => {
    const { ask, type, count, press, click, view } = await open();
    await ask();
    expect(count()).toBe('');
    await type('one');
    expect(count()).toBe('1 of 2');
    await press('Enter');
    expect(count()).toBe('2 of 2');
    await press('Enter', { shiftKey: true });
    expect(count()).toBe('1 of 2');
    await click('Previous match');
    expect(count()).toBe('2 of 2');
    await click('Next match');
    expect(count()).toBe('1 of 2');
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 6)));
    await type('One');
    expect(currentMatch(view.state)).toBe(1);
    await type('x');
    expect(count()).toBe('No matches');
  });

  it('says how many there are while none is selected', async () => {
    const { ask, type, count, view, stable, button } = await open('one one');
    await ask();
    await type('one');
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 2)));
    await stable();
    expect(count()).toBe('2 matches');
    view.dispatch(view.state.tr.delete(1, 5));
    await stable();
    expect(count()).toBe('1 match');
    await type('');
    expect(count()).toBe('');
    expect(button('Next match')!.getAttribute('aria-disabled')).toBe('true');
  });

  it('can look for the same case only', async () => {
    const { host, ask, type, count, stable } = await open();
    await ask();
    await type('One');
    expect(count()).toBe('1 of 2');
    host.querySelector<HTMLInputElement>('[role="switch"]')!.click();
    await stable();
    expect(count()).toBe('1 of 1');
  });

  it('replaces one, and all', async () => {
    const { ask, type, count, click, fields, view, press, button } = await open('a a a a');
    await ask();
    expect(fields()).toHaveLength(1);
    await click('Replace');
    expect(button('Replace')!.getAttribute('aria-expanded')).toBe('true');
    await type('a');
    await type('b', fields()[1]!);
    await click('Replace one');
    await press('Enter', {}, fields()[1]!);
    expect(view.state.doc.textContent).toBe('b b a a');
    expect(count()).toBe('1 of 2');
    await click('Replace all');
    expect(view.state.doc.textContent).toBe('b b b b');
    expect(count()).toBe('2 replaced');
    await type('b');
    expect(count()).toContain('of 4');
  });

  it('only finds in a document that can only be read', async () => {
    const { ask, type, count, fields, button, press, view, service } = await open('one one', true);
    await ask('replace');
    expect(fields()).toHaveLength(1);
    expect(button('Replace')).toBeUndefined();
    await type('one');
    await press('Enter');
    expect(count()).toBe('2 of 2');
    service.look(replaceAllMatches('two'));
    expect(service.run(replaceAllMatches('two'))).toBe(false);
    expect(view.state.doc.textContent).toBe('one one');
  });

  it('leaves Enter alone while a letter is being composed', async () => {
    const { ask, type, count, press } = await open();
    await ask();
    await type('one');
    await press('Enter', { isComposing: true });
    expect(count()).toBe('1 of 2');
  });

  it('takes the keys of the page around it, but no other keys', async () => {
    const { bar, fields, stable, press, ask } = await open();
    const key = (init: KeyboardEventInit) =>
      new KeyboardEvent('keydown', { cancelable: true, ...init });
    const other = key({ key: 'Escape' });
    bar.press(other);
    expect(other.defaultPrevented).toBe(false);
    const find = key({ key: 'f', ctrlKey: true });
    bar.press(find);
    await stable();
    expect(find.defaultPrevented).toBe(true);
    expect(fields()).toHaveLength(1);
    await press('Escape');
    const replace = key({ key: 'h', ctrlKey: true });
    bar.press(replace);
    await stable();
    expect(fields()).toHaveLength(2);
    await ask();
    expect((await press('a')).defaultPrevented).toBe(false);
  });
});
