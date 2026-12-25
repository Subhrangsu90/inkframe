import {
  closeSearch,
  createSetup,
  currentMatch,
  DEFAULT_EXTENSIONS,
  findNext,
  findPrevious,
  openSearch,
  replaceAllMatches,
  replaceMatch,
  searchOf,
  setSearch,
  showReplace,
} from '@nib0-ui/editor/core';
import { schema } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import { undo } from 'prosemirror-history';
import { EditorState, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

const { nodes, marks } = schema;
const text = (value: string, ...names: string[]) =>
  schema.text(
    value,
    names.map((name) => marks[name]!.create()),
  );
const p = (...content: (Node | string)[]) =>
  nodes['paragraph']!.create(
    null,
    content.map((one) => (typeof one === 'string' ? text(one) : one)),
  );

describe('search', () => {
  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  function open(...blocks: Node[]) {
    const { schema, plugins } = createSetup(DEFAULT_EXTENSIONS);
    const view = new EditorView(document.createElement('div'), {
      state: EditorState.create({ doc: nodes['doc']!.create(null, blocks), schema, plugins }),
    });
    cleanups.push(() => view.destroy());
    const run = (command: Command) => command(view.state, view.dispatch, view);
    const select = (from: number, to = from) =>
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, from, to)));
    const look = (text: string, matchCase = false) => {
      if (!searchOf(view.state)!.mode) run(openSearch('find'));
      run(setSearch({ text, matchCase }));
    };
    const found = () =>
      searchOf(view.state)!.matches.map(({ from, to }) =>
        view.state.doc.textBetween(from, to, '|', '|'),
      );
    const at = () => currentMatch(view.state);
    const lines = () => {
      const all: string[] = [];
      view.state.doc.descendants((node) => {
        if (node.isTextblock) all.push(node.textContent);
        return !node.isTextblock;
      });
      return all;
    };
    return { view, run, select, look, found, at, lines };
  }

  describe('what it finds', () => {
    it('finds text in any case, or only in the same case', () => {
      const { look, found } = open(p('One one ONE'));
      look('one');
      expect(found()).toEqual(['One', 'one', 'ONE']);
      look('One', true);
      expect(found()).toEqual(['One']);
    });

    it('finds text across formats, and not across blocks or line breaks', () => {
      const { look, found } = open(
        p('on', text('e t', 'bold'), 'wo'),
        p('one'),
        p('two', nodes['hard_break']!.create(), 'one two'),
      );
      look('one two');
      expect(found()).toEqual(['one two', 'one two']);
      look('onetwo');
      expect(found()).toEqual([]);
    });

    it('finds text in lists, tables, code and captions', () => {
      const cell = nodes['table_cell']!.create(null, p('a word'));
      const { look, found } = open(
        nodes['heading']!.create({ level: 1 }, text('A word')),
        p('word'),
        nodes['table']!.create(null, nodes['table_row']!.create(null, cell)),
        nodes['code_block']!.create(null, text('let word = 1;\nword++')),
        nodes['image']!.create(
          { src: 'nib-image:0b9e2f0a-6f0e-4c0e-9d5a-2f1f4c1f0a01' },
          nodes['caption']!.create(null, text('The word')),
        ),
      );
      look('word');
      expect(found()).toHaveLength(6);
    });

    it('takes the text as it is, without patterns', () => {
      const { look, found } = open(p('a.c abc (x) \\n $1'));
      for (const one of ['a.c', '(x)', '\\n', '$1']) {
        look(one);
        expect(found()).toEqual([one]);
      }
    });

    it('stays at the right place after letters that become longer in lower case', () => {
      const { look, found } = open(p('İİİ Café \u{1F600} Word ΟΔΟΣ'));
      look('word');
      expect(found()).toEqual(['Word']);
      look('CAFÉ');
      expect(found()).toEqual(['Café']);
      look('οδοσ');
      expect(found()).toEqual(['ΟΔΟΣ']);
    });

    it('takes a space that keeps words together for a space', () => {
      const { look, found } = open(p('10\u00a0kg'));
      look('10 kg', true);
      expect(found()).toHaveLength(1);
    });

    it('counts matches that would overlap once', () => {
      const { look, found } = open(p('aaaa'));
      look('aa');
      expect(found()).toEqual(['aa', 'aa']);
    });
  });

  describe('going from one to the next', () => {
    it('starts at the cursor, and goes round', () => {
      const { look, run, select, at } = open(p('a b a b a'));
      select(4);
      look('a');
      expect(at()).toBe(1);
      run(findNext);
      expect(at()).toBe(2);
      run(findNext);
      expect(at()).toBe(0);
      run(findPrevious);
      expect(at()).toBe(2);
    });

    it('stays at the same place while the query is typed', () => {
      const { look, select, at, view } = open(p('one on other'));
      select(4);
      look('o');
      const { from } = view.state.selection;
      look('on');
      expect(view.state.selection.from).toBe(from);
      look('other');
      expect(at()).toBe(0);
    });

    it('goes on from where the person clicked', () => {
      const { look, run, select, at } = open(p('a a a a'));
      look('a');
      select(5);
      expect(at()).toBe(-1);
      run(findPrevious);
      expect(at()).toBe(1);
      select(5);
      run(findNext);
      expect(at()).toBe(2);
    });

    it('leaves the selection when there is no match', () => {
      const { look, select, run, view } = open(p('one two'));
      select(3);
      look('x');
      expect(view.state.selection.from).toBe(3);
      expect(run(findNext)).toBe(false);
      expect(run(findPrevious)).toBe(false);
    });

    it('follows the text when it changes', () => {
      const { look, view, found, at } = open(p('one'), p('two one'));
      look('one');
      view.dispatch(view.state.tr.insertText('one ', 1));
      expect(found()).toHaveLength(3);
      expect(at()).toBe(1);
    });
  });

  describe('opening', () => {
    it('looks for the selected text', () => {
      const { run, select, view, at, found } = open(p('one two One'));
      select(1, 4);
      run(openSearch('find'));
      expect(searchOf(view.state)!.query.text).toBe('one');
      expect(found()).toHaveLength(2);
      expect(at()).toBe(0);
      // Now "One" is selected, which is still the same search.
      run(findNext);
      run(openSearch('find'));
      expect(searchOf(view.state)!.query.text).toBe('one');
    });

    it('keeps the last query when nothing useful is selected', () => {
      const { run, look, select, view, found } = open(p('one'), p('x'.repeat(300)));
      look('one');
      run(closeSearch);
      expect(found()).toEqual([]);
      for (const [from, to] of [
        [2, 2],
        [1, 10],
        [6, 306],
      ] as const) {
        select(from, to);
        run(openSearch('find'));
        expect(searchOf(view.state)!.query.text).toBe('one');
        run(closeSearch);
      }
    });

    it('keeps the replacing when it is asked for again', () => {
      const { run, view } = open(p('one'));
      const mode = () => searchOf(view.state)!.mode;
      expect(run(showReplace(true))).toBe(false);
      run(openSearch('replace'));
      run(openSearch('find'));
      expect(mode()).toBe('replace');
      run(showReplace(false));
      expect(mode()).toBe('find');
      run(openSearch('replace'));
      expect(mode()).toBe('replace');
      run(closeSearch);
      expect(run(closeSearch)).toBe(false);
      expect(run(setSearch({ text: 'one', matchCase: false }))).toBe(false);
    });

    it('opens with Ctrl+G too, which then goes to the next match', () => {
      const { view, look, at } = open(p('a a'));
      const press = (init: KeyboardEventInit) =>
        view.someProp('handleKeyDown', (handle) =>
          handle(view, new KeyboardEvent('keydown', { ctrlKey: true, ...init })),
        );
      expect(press({ key: 'g' })).toBe(true);
      expect(searchOf(view.state)!.mode).toBe('find');
      expect(press({ key: 'g' })).toBe(true);
      look('a');
      press({ key: 'g' });
      expect(at()).toBe(1);
      press({ key: 'G', keyCode: 71, shiftKey: true });
      expect(at()).toBe(0);
    });
  });

  describe('replacing', () => {
    it('replaces the match and goes to the next one', () => {
      const { look, run, lines, at, view } = open(p('one two one'), p('one'));
      look('one');
      run(replaceMatch('1'));
      expect(lines()).toEqual(['1 two one', 'one']);
      expect(at()).toBe(0);
      expect(view.state.selection.from).toBe(7);
      run(replaceMatch(''));
      run(replaceMatch('three'));
      expect(lines()).toEqual(['1 two ', 'three']);
      expect(view.state.selection.empty).toBe(true);
      expect(run(replaceMatch('x'))).toBe(false);
    });

    it('first goes to a match when none is selected', () => {
      const { look, run, select, lines, at } = open(p('one one'));
      look('one');
      select(3);
      run(replaceMatch('1'));
      expect(lines()).toEqual(['one one']);
      expect(at()).toBe(1);
    });

    it("doesn't replace its own new text next", () => {
      const { look, run, lines } = open(p('a a'));
      look('a');
      run(replaceMatch('aa'));
      run(replaceMatch('aa'));
      expect(lines()).toEqual(['aa aa']);
    });

    it('replaces all at once, and undo takes all of it back', () => {
      const { look, run, lines, view } = open(p('one two one'), p('One'));
      view.dispatch(view.state.tr.insertText('!', 12));
      look('one');
      run(replaceAllMatches('$1 & $&'));
      expect(lines()).toEqual(['$1 & $& two $1 & $&!', '$1 & $&']);
      run(undo);
      expect(lines()).toEqual(['one two one!', 'One']);
      run(undo);
      expect(lines()).toEqual(['one two one', 'One']);
    });

    it('takes back one replacement at a time', () => {
      const { look, run, lines } = open(p('aa'));
      // Side by side, which the history would join.
      look('a');
      run(replaceMatch('b'));
      run(replaceMatch('b'));
      expect(lines()).toEqual(['bb']);
      run(undo);
      expect(lines()).toEqual(['ba']);
    });

    it('keeps the format of the first letter', () => {
      const { look, run, view } = open(p('x ', text('wo', 'bold'), 'rd y'));
      look('word');
      run(replaceAllMatches('text'));
      expect(view.state.doc.firstChild!.eq(p('x ', text('text', 'bold'), ' y'))).toBe(true);
    });

    it('leaves a valid document when it takes all the text away', () => {
      const { look, run, view } = open(p('one'), nodes['code_block']!.create(null, text('one')));
      look('one');
      run(replaceAllMatches(''));
      expect(() => view.state.doc.check()).not.toThrow();
      expect(run(replaceAllMatches(''))).toBe(false);
    });
  });

  describe('the marks', () => {
    class FakeHighlight extends Set<StaticRange> {
      priority = 0;
    }
    const registry = new Map<string, FakeHighlight>();
    /** The blocks that are watched, and what tells that they come near the screen. */
    const watched = new Set<Element>();
    let tell = (_isIntersecting: boolean, ..._targets: Element[]) => {};
    const marked = (name: string) => [...(registry.get(name) ?? [])];
    beforeAll(() => {
      vi.stubGlobal('Highlight', FakeHighlight);
      vi.stubGlobal('CSS', { highlights: registry });
      vi.stubGlobal(
        'StaticRange',
        class {
          constructor(init: StaticRangeInit) {
            Object.assign(this, init);
          }
        },
      );
    });
    beforeEach(() => {
      watched.clear();
      vi.stubGlobal(
        'IntersectionObserver',
        class {
          constructor(callback: (entries: unknown[]) => void) {
            tell = (isIntersecting, ...targets) =>
              callback(targets.map((target) => ({ target, isIntersecting })));
          }
          observe = (one: Element) => watched.add(one);
          unobserve = (one: Element) => watched.delete(one);
          disconnect = () => watched.clear();
        },
      );
    });
    afterAll(() => vi.unstubAllGlobals());

    const openInPage = (...blocks: Node[]) => {
      const opened = open(...blocks);
      const place = document.body.appendChild(document.createElement('div'));
      place.append(opened.view.dom);
      cleanups.push(() => place.remove());
      return opened;
    };

    it('shows every match, and the current one apart', () => {
      const { look, run } = openInPage(p('one two'), p('one'));
      look('one');
      tell(true, ...watched);
      expect(marked('nib-match')).toHaveLength(2);
      const [current] = marked('nib-match-current');
      expect(current!.startContainer.textContent).toBe('one two');
      expect([current!.startOffset, current!.endOffset]).toEqual([0, 3]);
      run(closeSearch);
      expect(marked('nib-match')).toEqual([]);
      expect(marked('nib-match-current')).toEqual([]);
    });

    it('draws only the changed block again', () => {
      const { look, view } = openInPage(p('one'), p('one'));
      look('one');
      tell(true, ...watched);
      const before = marked('nib-match');
      view.dispatch(view.state.tr.insertText('one ', 1));
      const after = marked('nib-match');
      expect(after).toHaveLength(3);
      expect(after.filter((range) => before.includes(range))).toEqual([before[1]]);
    });

    it('marks only what is near the screen', () => {
      const { look, view, run } = openInPage(p('one'), p('two'), p('one one'));
      look('one');
      expect(marked('nib-match')).toEqual([]);
      const [first, last] = [...watched];
      expect(watched.size).toBe(2);
      tell(true, last!);
      expect(marked('nib-match')).toHaveLength(2);
      tell(true, first!);
      tell(false, last!);
      expect(marked('nib-match')).toHaveLength(1);
      // A block without a match is no longer watched.
      view.dispatch(view.state.tr.delete(1, 4));
      expect([...watched]).toEqual([last]);
      expect(marked('nib-match')).toEqual([]);
      run(closeSearch);
      expect(watched.size).toBe(0);
    });

    it('leaves nothing behind when the editor closes', () => {
      const { look, view } = openInPage(p('one'));
      look('one');
      tell(true, ...watched);
      expect(marked('nib-match')).toHaveLength(1);
      view.destroy();
      expect(watched.size).toBe(0);
      expect(marked('nib-match')).toEqual([]);
      expect(marked('nib-match-current')).toEqual([]);
    });
  });
});
