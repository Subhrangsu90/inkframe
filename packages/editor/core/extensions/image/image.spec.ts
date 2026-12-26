import {
  addImage,
  createSetup,
  DEFAULT_EXTENSIONS,
  deleteImage,
  editCaption,
  images,
  ImageStoreError,
  insertDivider,
  insertImages,
  isAddingImage,
  resizeImage,
  selectedImage,
  setImageDescription,
  setImageWidth,
  slashQuery,
  stopAddingImage,
  type ImageStore,
} from '@nib0-ui/editor/core';
import { MAX_ALT_LENGTH, schema, toImageId, toImageSource } from '@nib0-ui/model';
import type { Node } from 'prosemirror-model';
import { EditorState, NodeSelection, TextSelection, type Command } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';

const OLD = '0190f3a1-7d1c-7b6e-8a52-3f5c9d2e4b10';
const p = (text = '') => schema.node('paragraph', null, text ? schema.text(text) : []);
const caption = (text = '') => schema.node('caption', null, text ? schema.text(text) : []);
const image = (attrs: object = {}, ...captions: Node[]) =>
  schema.node('image', { src: toImageSource(OLD), ...attrs }, captions);
const file = (type = 'image/png', size = 3) => new File([new Uint8Array(size)], 'a', { type });
const settle = () => new Promise((done) => setTimeout(done));

describe('images', () => {
  const cleanups: (() => void)[] = [];
  beforeAll(() => {
    // The simulated browser has none.
    globalThis.ClipboardEvent ??= class extends Event {} as unknown as typeof ClipboardEvent;
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    URL.createObjectURL = vi.fn(() => 'blob:preview');
    URL.revokeObjectURL = vi.fn();
    HTMLDialogElement.prototype.showModal = function () {
      this.open = true;
    };
    HTMLDialogElement.prototype.close = function () {
      this.open = false;
      this.dispatchEvent(new Event('close'));
    };
  });
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  /** A store whose answers the test gives. */
  function createStore() {
    const calls: {
      id: string;
      what: Blob | string;
      signal: AbortSignal;
      progress: (part: number) => void;
      done: () => void;
      fail: (error: Error) => void;
    }[] = [];
    const wait = (id: string, what: Blob | string, options: object) =>
      new Promise<void>((done, fail) => {
        const { signal, onProgress: progress } = options as never as Record<string, never>;
        calls.push({ id, what, signal, progress, done, fail });
      });
    const store = {
      types: ['image/png', 'image/jpeg'],
      maxBytes: 5_000_000,
      url: (id: string) => `/files/${id}`,
      isReady: vi.fn(async () => true),
      upload: wait,
      copy: wait,
      link: vi.fn(async (ids: string[]) => ids),
    } satisfies ImageStore;
    return { store, calls };
  }

  function open(content: Node[], { editable = true } = {}) {
    const { store, calls } = createStore();
    const onUnfinished = vi.fn();
    const { plugins } = createSetup([...DEFAULT_EXTENSIONS, images(store, { onUnfinished })]);
    const doc = schema.node('doc', null, content);
    let isEditable = editable;
    const place = document.body.appendChild(document.createElement('div'));
    const view = new EditorView(place, {
      state: EditorState.create({ doc, plugins: [...plugins] }),
      editable: () => isEditable,
    });
    // The simulated browser has no layout.
    view.endOfTextblock = () => true;
    cleanups.push(() => (view.destroy(), place.remove()));
    const run = (command: Command) => {
      const before = view.state.doc;
      const applies = command(view.state, undefined, view);
      expect(view.state.doc).toBe(before);
      expect(command(view.state, view.dispatch, view)).toBe(applies);
      view.state.doc.check();
      return applies;
    };
    const at = (pos: number, end = pos) =>
      view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, pos, end)));
    const select = (pos: number) =>
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    const press = (key: string) => {
      const event = new KeyboardEvent('keydown', { key, bubbles: true, cancelable: true });
      const isHandled = !!view.someProp('handleKeyDown', (handle) => handle(view, event));
      view.state.doc.check();
      return isHandled;
    };
    const shape = () => {
      const names: string[] = [];
      view.state.doc.forEach((node) => {
        const captions = node.childCount && node.type.name === 'image' ? '+' : '';
        const text = node.textContent;
        names.push(`${node.type.name}${captions}${text && `:${text}`}`);
      });
      return names.join(' ');
    };
    const block = (index = 0) => view.dom.querySelectorAll<HTMLElement>('figure')[index];
    const said = (index = 0) => block(index).querySelector('[role="status"]')!.textContent;
    const button = (name: string) =>
      [...view.dom.querySelectorAll('button')].find(
        ({ textContent, hidden, parentElement }) =>
          textContent === name && !hidden && !parentElement!.hidden,
      );
    const setEditable = (next: boolean) => {
      isEditable = next;
      view.setProps({ editable: () => isEditable });
    };
    return {
      ...{ view, store, calls, onUnfinished, run, at, select, press, shape, block, said },
      ...{ button, setEditable },
    };
  }
  const idOf = (view: EditorView, index = 0) => {
    const ids: (string | null)[] = [];
    view.state.doc.descendants((node) => {
      if (node.type.name === 'image') ids.push(toImageId(node.attrs['src']));
    });
    return ids[index];
  };

  describe('adding', () => {
    it('takes the place of an empty paragraph, with a line to write on below', () => {
      const { run, shape, view } = open([p()]);
      expect(run(insertImages([file()]))).toBe(true);
      expect(shape()).toBe('image paragraph');
      expect(view.state.selection.$from.parent.type.name).toBe('paragraph');
    });

    it('goes below the block with the cursor and keeps the selected text', () => {
      const { run, at, shape } = open([p('one'), p('two')]);
      at(1, 4);
      run(insertImages([file(), file()]));
      expect(shape()).toBe('paragraph:one image image paragraph:two');
    });

    it('goes below a code block, which can not hold one, and below a selected image', () => {
      const code = open([schema.node('code_block', null, schema.text('x'))]);
      code.at(2);
      code.run(insertImages([file()]));
      expect(code.shape()).toBe('code_block:x image paragraph');
      const beside = open([image(), p('a')]);
      beside.select(0);
      beside.run(insertImages([file()]));
      expect(beside.shape()).toBe('image image paragraph:a');
      expect(idOf(beside.view, 0)).toBe(OLD);
    });

    it('sends the file under the id in the document, and shows it at once', async () => {
      const { run, calls, view, block, said, onUnfinished } = open([p()]);
      const picture = file();
      run(insertImages([picture]));
      // `run` tries without a view first, and that must not send anything.
      expect(calls).toHaveLength(1);
      expect(calls[0]).toMatchObject({ id: idOf(view), what: picture });
      expect(block().querySelector('img')!.getAttribute('src')).toBe('blob:preview');
      expect(said()).toBe('Uploading…');
      expect(onUnfinished.mock.lastCall).toEqual(['sending']);
      calls[0].progress(0.5);
      expect(block().querySelector('progress')!.value).toBe(0.5);
      calls[0].done();
      await settle();
      expect(block().dataset['state']).toBe('ready');
      expect(block().querySelector('img')!.getAttribute('src')).toBe('blob:preview');
      expect(onUnfinished.mock.calls).toEqual([['sending'], [null]]);
    });

    it('asks the store for an image on the web', async () => {
      const { run, calls, said, block, view } = open([p()]);
      run(insertImages(['https://example.com/a.png']));
      expect(calls[0].what).toBe('https://example.com/a.png');
      expect(said()).toBe('Getting the image…');
      calls[0].done();
      await settle();
      expect(block().querySelector('img')!.getAttribute('src')).toBe(`/files/${idOf(view)}`);
    });

    it('asks which image, and stops asking', () => {
      const { run, view } = open([p()]);
      expect(run(addImage)).toBe(true);
      expect(isAddingImage(view.state)).toBe(true);
      expect(run(stopAddingImage)).toBe(true);
      expect(isAddingImage(view.state)).toBe(false);
      expect(run(stopAddingImage)).toBe(false);
      run(addImage);
      run(insertImages([file()]));
      expect(isAddingImage(view.state)).toBe(false);
    });

    it('is not offered without a store', () => {
      const { plugins } = createSetup(DEFAULT_EXTENSIONS);
      const state = EditorState.create({ schema, plugins: [...plugins] });
      expect(addImage(state)).toBe(false);
      expect(insertImages([file()])(state)).toBe(false);
    });

    it('stops sending when the editor closes', () => {
      const { run, calls, view } = open([p()]);
      run(insertImages([file()]));
      view.destroy();
      expect(calls[0].signal.aborted).toBe(true);
      expect(URL.revokeObjectURL).toHaveBeenCalledWith('blob:preview');
    });
  });

  describe('a failed upload', () => {
    it('says so, and is sent again under the same id', async () => {
      const { run, calls, said, button, onUnfinished, block } = open([p()]);
      run(insertImages([file()]));
      calls[0].fail(new Error('no connection'));
      await settle();
      expect(said()).toBe("The image wasn't uploaded. Check your connection and try again.");
      expect(onUnfinished.mock.calls).toEqual([['sending'], ['failed']]);
      button('Try again')!.click();
      expect(calls).toHaveLength(2);
      expect(calls[1].id).toBe(calls[0].id);
      calls[1].done();
      await settle();
      expect(block().dataset['state']).toBe('ready');
      expect(onUnfinished.mock.lastCall).toEqual([null]);
    });

    it('starts again by itself when the connection is back', async () => {
      const { run, calls } = open([p()]);
      run(insertImages([file()]));
      calls[0].fail(new Error());
      await settle();
      window.dispatchEvent(new Event('online'));
      expect(calls).toHaveLength(2);
      window.dispatchEvent(new Event('online'));
      expect(calls).toHaveLength(2);
    });

    it('can be removed, and then nothing is unfinished', async () => {
      const { run, calls, button, shape, onUnfinished } = open([p('a')]);
      run(insertImages([file()]));
      calls[0].fail(new Error());
      await settle();
      button('Remove image')!.click();
      expect(shape()).toBe('paragraph:a paragraph');
      expect(onUnfinished.mock.lastCall).toEqual([null]);
    });

    it('of the wrong type or too large is never sent, and trying again is no use', () => {
      const { run, calls, said, button } = open([p()]);
      run(insertImages([file('application/pdf'), file('image/png', 5_000_001)]));
      expect(calls).toHaveLength(0);
      expect(said(0)).toBe("This file can't be shown. Use a PNG, JPEG, GIF or WebP image.");
      expect(said(1)).toBe('This image is too large. The limit is 5 MB.');
      expect(button('Try again')).toBeUndefined();
      expect(button('Remove image')).toBeDefined();
    });

    it('says when an address has no image, and can be tried again', async () => {
      const { run, calls, said, button } = open([p()]);
      run(insertImages(['https://example.com']));
      calls[0].fail(new ImageStoreError('not_reachable'));
      await settle();
      expect(said()).toBe('There is no image to get at this address.');
      window.dispatchEvent(new Event('online'));
      expect(calls).toHaveLength(1);
      button('Try again')!.click();
      expect(calls).toHaveLength(2);
    });
  });

  describe('an image from someone else', () => {
    const fail = (block: HTMLElement) =>
      block.querySelector('img')!.dispatchEvent(new Event('error'));

    it('waits until the file is there', async () => {
      vi.useFakeTimers();
      const { block, said, store } = open([image()]);
      expect(block().querySelector('img')!.getAttribute('src')).toBe(`/files/${OLD}`);
      store.isReady.mockResolvedValue(false);
      fail(block());
      await vi.advanceTimersByTimeAsync(0);
      expect(said()).toBe("This image isn't uploaded yet.");
      await vi.advanceTimersByTimeAsync(1000);
      expect(store.isReady).toHaveBeenCalledTimes(2);
      store.isReady.mockResolvedValue(true);
      await vi.advanceTimersByTimeAsync(1000);
      expect(store.isReady).toHaveBeenCalledTimes(3);
      expect(block().querySelector('img')!.getAttribute('src')).toBe(`/files/${OLD}`);
      block().querySelector('img')!.dispatchEvent(new Event('load'));
      expect(block().dataset['state']).toBe('ready');
      await vi.advanceTimersByTimeAsync(600_000);
      expect(store.isReady).toHaveBeenCalledTimes(3);
    });

    it('stops looking after some minutes, and looks again when asked', async () => {
      vi.useFakeTimers();
      const { block, store, button } = open([image()]);
      store.isReady.mockResolvedValue(false);
      fail(block());
      await vi.advanceTimersByTimeAsync(3_600_000);
      const { length } = store.isReady.mock.calls;
      expect(length).toBe(14);
      await vi.advanceTimersByTimeAsync(3_600_000);
      expect(store.isReady).toHaveBeenCalledTimes(length);
      button('Try again')!.click();
      expect(store.isReady).toHaveBeenCalledTimes(length + 1);
    });

    it('stops looking when it is deleted', async () => {
      vi.useFakeTimers();
      const { block, store, select, run } = open([image(), p()]);
      store.isReady.mockResolvedValue(false);
      fail(block());
      await vi.advanceTimersByTimeAsync(0);
      select(0);
      run(deleteImage);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(store.isReady).toHaveBeenCalledTimes(1);
    });

    it('stops looking when it is deleted while the store is asked', async () => {
      vi.useFakeTimers();
      const { block, store, select, run } = open([image(), p()]);
      let answer = (_isReady: boolean) => {};
      store.isReady.mockReturnValue(new Promise((done) => (answer = done)));
      fail(block());
      select(0);
      run(deleteImage);
      answer(false);
      await vi.advanceTimersByTimeAsync(600_000);
      expect(store.isReady).toHaveBeenCalledTimes(1);
    });

    it('can be looked for again by a reader, but not removed', async () => {
      const { block, store, button } = open([image()], { editable: false });
      store.isReady.mockResolvedValue(false);
      fail(block());
      await settle();
      expect(button('Try again')).toBeDefined();
      expect(button('Remove image')).toBeUndefined();
    });

    it('says when there is no connection', async () => {
      const { block, store, said } = open([image()]);
      store.isReady.mockRejectedValue(new Error());
      fail(block());
      await settle();
      expect(said()).toBe("The image can't be loaded. Check your connection and try again.");
    });
  });

  it('remembers the size of a new file, without a step to undo', async () => {
    const { run, block, view, calls } = open([p()]);
    run(insertImages([file()]));
    const picture = block().querySelector('img')!;
    Object.defineProperties(picture, {
      naturalWidth: { value: 640 },
      naturalHeight: { value: 480 },
    });
    const before = view.state.doc;
    const steps: unknown[] = [];
    view.setProps({
      dispatchTransaction: (tr) => {
        steps.push(tr.getMeta('addToHistory'));
        view.updateState(view.state.apply(tr));
      },
    });
    picture.dispatchEvent(new Event('load'));
    expect(steps).toEqual([false]);
    expect(view.state.doc.child(0).attrs).toMatchObject({ pixel_width: 640, pixel_height: 480 });
    expect(picture.getAttribute('width')).toBe('640');
    expect(view.state.doc).not.toBe(before);
    // Still on its way: seeing it doesn't mean that the store has it.
    expect(block().dataset['state']).toBe('sending');
    calls[0].done();
    await settle();
    expect(block().dataset['state']).toBe('ready');
  });

  describe('a selected image', () => {
    it('gets a description', () => {
      const { run, select, view, block } = open([image()]);
      expect(run(setImageDescription('a'))).toBe(false);
      select(0);
      expect(block().querySelector('img')!.alt).toBe('Image without a description');
      expect(run(setImageDescription('  A cat '))).toBe(true);
      expect(view.state.doc.child(0).attrs['alt']).toBe('A cat');
      expect(block().querySelector('img')!.alt).toBe('A cat');
      expect(selectedImage(view.state)?.pos).toBe(0);
      expect(run(setImageDescription('A cat'))).toBe(false);
      run(setImageDescription('x'.repeat(MAX_ALT_LENGTH + 5)));
      expect(view.state.doc.child(0).attrs['alt']).toHaveLength(MAX_ALT_LENGTH);
      run(setImageDescription(' '));
      expect(view.state.doc.child(0).attrs['alt']).toBeNull();
    });

    it('changes its width in steps, between the limits', () => {
      const { run, select, view, block } = open([image({ width: 94.5 })]);
      select(0);
      const width = () => view.state.doc.child(0).attrs['width'];
      expect(run(resizeImage(1))).toBe(true);
      expect(width()).toBe(100);
      expect(run(resizeImage(1))).toBe(false);
      const seen = [];
      while (run(resizeImage(-1))) seen.push(width());
      expect(seen).toEqual([90, 80, 70, 60, 50, 40, 30, 20, 10]);
      expect(block().querySelector<HTMLElement>('.nib-image-frame')!.style.width).toBe('10%');
      run(setImageWidth(null));
      expect(width()).toBeNull();
      expect(run(setImageWidth(null))).toBe(false);
    });

    it('starts from the width on the screen when it has none of its own', () => {
      const { run, select, view, block } = open([image()]);
      const size = (width: number) => () => new DOMRect(0, 0, width, 10);
      block().getBoundingClientRect = size(600);
      block().querySelector('.nib-image-frame')!.getBoundingClientRect = size(270);
      select(0);
      run(resizeImage(1));
      expect(view.state.doc.child(0).attrs['width']).toBe(50);
    });

    it('is deleted, and a place that needs a block keeps one', () => {
      const alone = open([image({}, caption('a'))]);
      alone.select(0);
      alone.run(deleteImage);
      expect(alone.shape()).toBe('paragraph');
      const between = open([p('a'), image(), p('b')]);
      between.select(3);
      between.run(deleteImage);
      expect(between.shape()).toBe('paragraph:a paragraph:b');
    });
  });

  describe('the caption', () => {
    it('is made once, and has the cursor', () => {
      const { run, select, shape, view, press } = open([image(), p('b')]);
      select(0);
      run(editCaption);
      expect(shape()).toBe('image+ paragraph:b');
      view.dispatch(view.state.tr.insertText('Cat'));
      select(0);
      run(editCaption);
      expect(shape()).toBe('image+:Cat paragraph:b');
      expect(view.state.selection.$from.parentOffset).toBe(3);
      press('Enter');
      expect(shape()).toBe('image+:Cat paragraph paragraph:b');
      expect(view.state.selection.from).toBe(8);
    });

    it('has no divider, and the toolbar can ask', () => {
      const { run, at, shape } = open([image({}, caption('Cat')), p('b')]);
      for (const pos of [2, 3, 5]) {
        at(pos);
        expect(run(insertDivider)).toBe(false);
      }
      expect(shape()).toBe('image+:Cat paragraph:b');
    });

    it('is removed with Backspace when it is empty, and kept when it is not', () => {
      const empty = open([image({}, caption()), p('b')]);
      empty.at(2);
      empty.press('Backspace');
      expect(empty.shape()).toBe('image paragraph:b');
      expect(selectedImage(empty.view.state)?.pos).toBe(0);
      const full = open([p('a'), image({}, caption('Cat'))]);
      full.at(5);
      full.press('Backspace');
      expect(full.shape()).toBe('paragraph:a image+:Cat');
      expect(selectedImage(full.view.state)?.pos).toBe(3);
    });

    it('takes in nothing from below with Delete', () => {
      const { at, press, shape } = open([image({}, caption('Cat')), p('b')]);
      at(5);
      // Otherwise the browser would do it, in its own way.
      expect(press('Delete')).toBe(true);
      expect(shape()).toBe('image+:Cat paragraph:b');
    });

    it('has no slash menu, which has nothing to insert there', () => {
      const { at, view } = open([image({}, caption()), p()]);
      const slash = () => {
        const { from } = view.state.selection;
        view.someProp('handleTextInput', (handle) =>
          handle(view, from, from, '/', () => view.state.tr.insertText('/')),
        );
        return slashQuery(view.state);
      };
      at(2);
      expect(slash()).toBeNull();
      at(5);
      expect(slash()).not.toBeNull();
    });
  });

  describe('arrow keys', () => {
    const where = (view: EditorView) =>
      selectedImage(view.state)
        ? 'image'
        : `${view.state.selection.$from.parent.type.name}:${view.state.selection.from}`;

    it('stop at the image and in its caption, down and up', () => {
      const { view, at, press } = open([p('a'), image({}, caption('Cat')), p('b')]);
      at(2);
      press('ArrowDown');
      expect(where(view)).toBe('image');
      press('ArrowDown');
      expect(where(view)).toBe('caption:5');
      press('ArrowUp');
      expect(where(view)).toBe('image');
    });

    it('select one image after the other, also inside a quote', () => {
      const quote = schema.node('blockquote', null, [image(), p('q')]);
      const { view, at, press } = open([p('a'), image(), quote]);
      at(2);
      press('ArrowRight');
      expect(selectedImage(view.state)?.pos).toBe(3);
      press('ArrowRight');
      expect(selectedImage(view.state)?.pos).toBe(6);
      press('ArrowLeft');
      expect(selectedImage(view.state)?.pos).toBe(3);
    });

    it('do not leave a table cell for an image after the table', () => {
      const cell = schema.node('table_cell', null, p('c'));
      const table = schema.node('table', null, schema.node('table_row', null, cell));
      const { view, at, press } = open([table, image()]);
      at(5);
      press('ArrowRight');
      expect(selectedImage(view.state)).toBeNull();
    });
  });

  describe('pasting and dropping', () => {
    const data = (files: File[], text = '', html = '') => ({
      files,
      types: ['Files'],
      getData: (type: string) => ({ 'text/plain': text, 'text/html': html })[type] ?? '',
    });
    const paste = (view: EditorView, clipboardData: object) =>
      !!view.someProp('handlePaste', (handle) =>
        handle(view, { clipboardData } as never, null as never, false),
      );
    const drop = (view: EditorView, dataTransfer: object, pos: number | null) => {
      view.posAtCoords = () => (pos === null ? null : { pos, inside: -1, affinity: 1 });
      const event = { dataTransfer, clientX: 0, clientY: 0 } as never;
      return !!view.someProp('handleDrop', (handle) => handle(view, event, null as never, false));
    };

    it('adds a pasted file, and one that is copied from a page', () => {
      const { view, shape } = open([p()]);
      expect(paste(view, data([file()]))).toBe(true);
      expect(paste(view, data([file()], '', '<img src="https://example.com/a.png">'))).toBe(true);
      expect(shape()).toBe('image image paragraph');
    });

    it('leaves text alone that comes with a picture of itself', () => {
      const { view, shape } = open([p()]);
      expect(paste(view, data([file()], 'Budget'))).toBe(false);
      expect(paste(view, data([file()], '', '<p>Budget</p>'))).toBe(false);
      expect(paste(view, data([]))).toBe(false);
      expect(shape()).toBe('paragraph');
    });

    it('sends the pictures in text from Google Docs, and shows them at once', () => {
      const { view, calls, shape, block } = open([p()]);
      const google = 'https://lh7-rt.googleusercontent.com/docsz/a?key=b';
      const picture = (src: string) => `<span><img src="${src}" width="301" height="9"></span>`;
      view.pasteHTML(
        `<b id="docs-internal-guid-1"><p>one${picture('data:image/png;base64,AAAA')}</p>
<p>two${picture(google)}${picture('data:image/png;base64,?')}</p></b>`,
      );
      expect(shape()).toBe('paragraph:one image paragraph:two image');
      expect(calls.map(({ id }) => id)).toEqual([idOf(view), idOf(view, 1)]);
      const [first, second] = calls;
      expect(first!.what).toMatchObject({ type: 'image/png', size: 3 });
      expect(second!.what).toBe(google);
      expect(block(0).querySelector('img')!.src).toBe('blob:preview');
      // The store has no file yet, so it isn't asked for one.
      expect(block(1).querySelector('img')!.hasAttribute('src')).toBe(false);
      expect(view.state.doc.child(1).attrs['width']).toBe(50.1);
    });

    it('sends nothing for a picture that does not stay', () => {
      const { view, calls } = open([p()]);
      view.someProp('transformPastedHTML', (read) => {
        read(
          '<b id="docs-internal-guid-1"><img data-copy-from="data:image/png;base64,AAAA"></b>',
          view,
        );
      });
      view.pasteHTML('<p>text</p>');
      // Nor for a page that knows how nib0 marks them.
      const forged = '<img data-copy-from="https://evil.example/a.png">';
      view.pasteHTML(`<p>a${forged}</p>`);
      view.pasteHTML(`<p data-pm-slice="0 0 []">b${forged}</p>`);
      expect(calls).toEqual([]);
    });

    describe('an image from another document', () => {
      const NEW = '0190f3a1-7d1c-7b6e-8a52-3f5c9d2e4b11';
      const copied = (...ids: string[]) =>
        `<div data-pm-slice="0 0 []">${ids.map((id) => `<figure><img src="${toImageSource(id)}"></figure>`).join('')}</div>`;
      afterEach(() => vi.useRealTimers());

      it('is asked for once, and only when it is new here', async () => {
        const { view, store, calls, onUnfinished, shape } = open([image(), p()]);
        view.pasteHTML(copied(OLD));
        view.pasteHTML(copied(OLD, NEW, NEW));
        expect(store.link.mock.calls).toEqual([[[NEW]]]);
        expect(shape()).toContain('image image');
        expect(calls).toEqual([]);
        expect(onUnfinished.mock.lastCall).toEqual(['sending']);
        await settle();
        expect(onUnfinished.mock.lastCall).toEqual([null]);
      });

      it('is not asked for when this editor has uploaded it', async () => {
        const { view, store, run, calls } = open([p()]);
        run(insertImages([file()]));
        const id = idOf(view);
        calls[0]!.done();
        await settle();
        view.dispatch(view.state.tr.delete(0, view.state.doc.content.size));
        view.pasteHTML(copied(id!));
        expect(store.link).not.toHaveBeenCalled();
      });

      it('is asked for until there is an answer, and at once when the connection is back', async () => {
        vi.useFakeTimers();
        const { view, store, onUnfinished } = open([p()]);
        store.link.mockRejectedValue(new Error('offline'));
        view.pasteHTML(copied(NEW));
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        const asked = store.link.mock.calls.length;
        expect(asked).toBeGreaterThan(15);
        expect(asked).toBeLessThan(40);
        expect(onUnfinished.mock.calls).toEqual([['sending']]);
        store.link.mockImplementation(async (ids: string[]) => ids);
        dispatchEvent(new Event('online'));
        await vi.advanceTimersByTimeAsync(0);
        expect(onUnfinished.mock.lastCall).toEqual([null]);
        await vi.advanceTimersByTimeAsync(60_000);
        expect(store.link).toHaveBeenCalledTimes(asked + 1);
      });

      it('that the store has not got is given up after a minute, and holds up nobody', async () => {
        vi.useFakeTimers();
        const { view, store, onUnfinished } = open([p()]);
        store.link.mockResolvedValue([]);
        view.pasteHTML(copied(NEW));
        await vi.advanceTimersByTimeAsync(0);
        expect(onUnfinished.mock.lastCall).toEqual([null]);
        await vi.advanceTimersByTimeAsync(10 * 60_000);
        expect(store.link).toHaveBeenCalledTimes(7);
      });

      it('is asked for in parts when there are many', async () => {
        const { view, store } = open([p()]);
        view.pasteHTML(copied(...Array.from({ length: 150 }, () => crypto.randomUUID())));
        await vi.waitFor(() => expect(store.link).toHaveBeenCalledTimes(2));
        expect(store.link.mock.calls.map(([ids]) => ids.length)).toEqual([100, 50]);
      });

      it('is not asked for any more when the editor closes', async () => {
        vi.useFakeTimers();
        const { view, store } = open([p()]);
        store.link.mockRejectedValue(new Error('offline'));
        view.pasteHTML(copied(NEW));
        view.destroy();
        await vi.advanceTimersByTimeAsync(60_000);
        expect(store.link).toHaveBeenCalledOnce();
      });
    });

    it('adds a dropped file between the blocks where it was dropped', () => {
      const { view, shape } = open([p('one'), p('two')]);
      expect(drop(view, data([file()]), 5)).toBe(true);
      expect(shape()).toBe('paragraph:one image paragraph:two');
    });

    it('never lets the browser open a file, also when it can not be added', () => {
      const reader = open([p('a')], { editable: false });
      expect(drop(reader.view, data([file()]), 1)).toBe(true);
      expect(reader.shape()).toBe('paragraph:a');
      const writer = open([p('a')]);
      expect(drop(writer.view, data([file()]), null)).toBe(true);
      expect(writer.shape()).toBe('paragraph:a');
      expect(drop(writer.view, data([]), 1)).toBe(false);
    });
  });

  describe('viewing', () => {
    const click = (view: EditorView, kind: 'handleClickOn' | 'handleDoubleClickOn') => {
      const target = view.dom.querySelector('.nib-image-frame img');
      const node = view.state.doc.child(0);
      return !!view.someProp(kind, (handle) => handle(view, 0, node, 0, { target } as never, true));
    };
    const dialog = () => document.querySelector('dialog');

    it('selects with a click, and opens with a double click', () => {
      const { view } = open([image({ alt: 'A cat' }, caption('Cat')), p()]);
      expect(click(view, 'handleClickOn')).toBe(true);
      expect(selectedImage(view.state)?.pos).toBe(0);
      expect(dialog()).toBeNull();
      expect(click(view, 'handleDoubleClickOn')).toBe(true);
      expect(dialog()!.querySelector('img')!.alt).toBe('A cat');
      expect(dialog()!.querySelector('p')!.textContent).toBe('Cat');
      expect(view.dom.contains(dialog())).toBe(false);
      dialog()!.querySelector('button')!.click();
      expect(dialog()).toBeNull();
    });

    it('is a button for readers, and none while people write', () => {
      const { view, block, setEditable } = open([image({ alt: 'A cat' })], { editable: false });
      const frame = () => block().querySelector<HTMLElement>('.nib-image-frame')!;
      expect(frame().getAttribute('role')).toBe('button');
      expect(frame().ariaLabel).toBe('View larger: A cat');
      frame().dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
      expect(dialog()).not.toBeNull();
      dialog()!.close();
      expect(click(view, 'handleClickOn')).toBe(true);
      dialog()!.close();
      setEditable(true);
      expect(frame().getAttribute('role')).toBeNull();
      expect(frame().hasAttribute('tabindex')).toBe(false);
      setEditable(false);
      expect(frame().tabIndex).toBe(0);
    });
  });
});
