import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  countSelected,
  countText,
  createSetup,
  DEFAULT_EXTENSIONS,
  EditorService,
} from '@nib0-ui/editor/core';
import { schema } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import { AllSelection, EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { CellSelection } from 'prosemirror-tables';
import { EditorView } from 'prosemirror-view';
import { StatusBar } from './status-bar';

const p = (...content: (string | Node)[]) =>
  schema.node(
    'paragraph',
    null,
    content.map((part) => (typeof part === 'string' ? schema.text(part) : part)),
  );
const doc = (...blocks: Node[]) => schema.node('doc', null, blocks);

describe('counting text', () => {
  const count = (text: string) => {
    const { words, characters } = countText(doc(p(text)));
    return [words, characters];
  };

  it.each([
    ['one two  three ', [3, 15]],
    ["don't well-known 3.5", [3, 20]],
    ['one – two & three', [3, 17]],
    ['日本語 and かな', [6, 10]],
    ['ok 👍', [1, 4]],
    ['कितने शब्द', [2, 10]],
  ])('%s', (text, expected) => expect(count(text)).toEqual(expected));

  it('counts lists, tables and code, and words on two lines', () => {
    const cell = (text: string) => schema.node('table_cell', null, [p(text)]);
    const all = doc(
      p('a', schema.node('hard_break'), 'b'),
      schema.node('list', null, [schema.node('list_item', null, [p('c d')])]),
      schema.node('table', null, [schema.node('table_row', null, [cell('e'), cell('f')])]),
      schema.node('code_block', null, [schema.text('g()\nh')]),
      schema.node('divider'),
      p(),
    );
    expect(countText(all)).toEqual({ words: 8, characters: 12 });
    expect(countSelected(all, new AllSelection(all))).toEqual(countText(all));
  });

  it('counts only what is selected', () => {
    const text = doc(p('one two'), p('three'), p('four five'));
    // From "two" to "fo".
    expect(countSelected(text, TextSelection.create(text, 5, 19))).toEqual({
      words: 3,
      characters: 10,
    });
    expect(countSelected(text, TextSelection.create(text, 5))).toBeNull();
    expect(countSelected(text, NodeSelection.create(text, 9))).toEqual({ words: 1, characters: 5 });

    const cell = (content: string) => schema.node('table_cell', null, [p(content)]);
    const row = (...cells: string[]) => schema.node('table_row', null, cells.map(cell));
    const table = doc(schema.node('table', null, [row('a', 'bb'), row('ccc', 'dddd')]));
    // The first column, without the cells between.
    expect(countSelected(table, CellSelection.create(table, 2, 15))).toEqual({
      words: 2,
      characters: 4,
    });
  });
});

describe('StatusBar', () => {
  const cleanups: (() => void)[] = [];
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
    vi.useRealTimers();
  });

  function open(text: string) {
    const service = TestBed.configureTestingModule({ providers: [EditorService] }).inject(
      EditorService,
    );
    const fixture = TestBed.createComponent(StatusBar);
    fixture.componentRef.setInput('service', service);
    const host = fixture.nativeElement as HTMLElement;
    const shown = () => {
      fixture.detectChanges();
      return [...host.querySelectorAll('span')].map((span) => span.textContent);
    };
    expect(shown()).toEqual([]);

    const { plugins } = createSetup(DEFAULT_EXTENSIONS);
    const state = EditorState.create({
      doc: doc(text ? p(text) : p()),
      plugins: [...plugins],
    });
    const view = new EditorView(document.createElement('div'), {
      state,
      plugins: [service.connect(signal(true))],
    });
    cleanups.push(() => view.destroy());
    return { view, shown, service };
  }

  it('shows words, characters and the time to read them, also to readers', () => {
    expect(open('').shown()).toEqual(['0 words', '0 characters']);
    TestBed.resetTestingModule();
    expect(open('a').shown()).toEqual(['1 word', '1 character', '1 min read']);
    TestBed.resetTestingModule();
    expect(open('word '.repeat(1204)).shown()).toEqual([
      '1,204 words',
      '6,020 characters',
      '5 min read',
    ]);
  });

  it('follows typing and the selection, a moment later', () => {
    const { view, shown, service } = open('one two');
    shown();
    view.dispatch(view.state.tr.insertText('zero ', 1));
    expect(shown()[0]).toBe('2 words');
    vi.advanceTimersByTime(200);
    // Goes on while someone types without a pause.
    view.dispatch(view.state.tr.insertText('and ', 1));
    shown();
    vi.advanceTimersByTime(100);
    expect(shown()[0]).toBe('4 words');

    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 1, 9)));
    shown();
    vi.advanceTimersByTime(300);
    expect(shown()).toEqual(['2 words selected', '8 characters']);
    service.disconnect();
    expect(shown()).toEqual([]);
  });
});
