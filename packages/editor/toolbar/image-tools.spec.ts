import { signal } from '@angular/core';
import { TestBed } from '@angular/core/testing';
import {
  addImage,
  createSetup,
  DEFAULT_EXTENSIONS,
  EditorService,
  images,
  isAddingImage,
  selectedImage,
  type ImageStore,
} from '@nib0-ui/editor/core';
import { schema, toImageSource } from '@nib0-ui/model';
import { EditorState, NodeSelection, TextSelection } from 'prosemirror-state';
import { EditorView } from 'prosemirror-view';
import { ImageTools, toWebAddress } from './image-tools';

const SRC = toImageSource('0190f3a1-7d1c-7b6e-8a52-3f5c9d2e4b10');

describe('ImageTools', () => {
  beforeAll(() => {
    Range.prototype.getClientRects = () => [] as unknown as DOMRectList;
    Range.prototype.getBoundingClientRect = () => new DOMRect();
    URL.createObjectURL = () => 'blob:preview';
    URL.revokeObjectURL = () => undefined;
    // The simulated browser has no layout. Everything is at the same place, in sight.
    vi.spyOn(Element.prototype, 'getBoundingClientRect').mockImplementation(
      () => new DOMRect(100, 100, 300, 300),
    );
  });
  afterAll(() => vi.restoreAllMocks());

  const cleanups: (() => void)[] = [];
  afterEach(() => {
    for (const cleanup of cleanups.splice(0)) cleanup();
  });

  async function open() {
    const service = TestBed.configureTestingModule({ providers: [EditorService] }).inject(
      EditorService,
    );
    const sent: (Blob | string)[] = [];
    const send = async (_id: string, what: Blob | string) => {
      sent.push(what);
      throw new Error();
    };
    const store: ImageStore = {
      types: ['image/png', 'image/gif'],
      maxBytes: 100,
      url: (id) => `/files/${id}`,
      isReady: async () => true,
      upload: send,
      copy: send,
      link: async (ids) => ids,
    };
    const readOnly = signal(false);
    const { plugins, made } = createSetup([...DEFAULT_EXTENSIONS, images(store)]);
    const doc = schema.node('doc', null, [
      schema.node('image', { src: SRC, width: 50 }),
      schema.node('paragraph', null, schema.text('a')),
    ]);
    const place = document.body.appendChild(document.createElement('div'));
    const view = new EditorView(place, {
      state: EditorState.create({ doc, plugins: [...plugins] }),
      plugins: [service.connect(readOnly)],
    });
    service.use(made.keys());
    cleanups.push(() => (view.destroy(), place.remove()));
    const fixture = TestBed.createComponent(ImageTools);
    fixture.componentRef.setInput('service', service);
    const host = fixture.nativeElement as HTMLElement;
    document.body.append(host);
    cleanups.push(() => host.remove());
    const stable = async () => {
      await fixture.whenStable();
      await new Promise((done) => requestAnimationFrame(done));
      await fixture.whenStable();
    };
    const select = async () => {
      view.focus();
      view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, 0)));
      await stable();
    };
    const button = (name: string) =>
      [...host.querySelectorAll('button')].find(
        (one) => (one.ariaLabel ?? one.textContent!.trim()) === name,
      )!;
    const click = async (name: string, detail = 1) => {
      button(name).dispatchEvent(new MouseEvent('click', { bubbles: true, detail }));
      await stable();
    };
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
    const submit = async () => {
      host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
      await stable();
    };
    const attrs = () => view.state.doc.child(0).attrs;
    return {
      service,
      view,
      host,
      sent,
      readOnly,
      stable,
      select,
      button,
      click,
      press,
      submit,
      attrs,
    };
  }

  it('shows the tools only for a selected image', async () => {
    const { host, select, view, stable, readOnly } = await open();
    await stable();
    expect(host.querySelector('[role="toolbar"]')).toBeNull();
    await select();
    const names = [...host.querySelectorAll('button')].map((one) => one.ariaLabel);
    expect(names).toEqual([
      'Make smaller',
      'Make larger',
      'Original size',
      'Describe image',
      'Caption',
      'View larger',
      'Delete image',
    ]);
    readOnly.set(true);
    await stable();
    expect(host.querySelector('button')).toBeNull();
    readOnly.set(false);
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)));
    await stable();
    expect(host.querySelector('button')).toBeNull();
  });

  it('changes the size, and says when a tool does nothing', async () => {
    const { select, click, attrs, button } = await open();
    await select();
    await click('Make larger');
    expect(attrs()['width']).toBe(60);
    await click('Original size');
    expect(attrs()['width']).toBeNull();
    expect(button('Original size').getAttribute('aria-disabled')).toBe('true');
    await click('Original size');
    expect(attrs()['width']).toBeNull();
  });

  it('is reached with Tab, goes round with the arrows, and gives the focus back', async () => {
    const { select, press, view, button, click } = await open();
    await select();
    expect((await press(view.dom, 'Tab')).defaultPrevented).toBe(true);
    expect(document.activeElement).toBe(button('Make smaller'));
    await press(document.activeElement!, 'ArrowLeft');
    expect(document.activeElement).toBe(button('Delete image'));
    await press(document.activeElement!, 'ArrowRight');
    await press(document.activeElement!, 'Tab');
    expect(document.activeElement).toBe(button('Make larger'));
    // Pressed with a key, it keeps the focus to be pressed again.
    await click('Make larger', 0);
    expect(document.activeElement).toBe(button('Make larger'));
    await click('Make larger', 1);
    expect(document.activeElement).toBe(view.dom);
    await press(view.dom, 'Tab');
    await press(document.activeElement!, 'Escape');
    expect(document.activeElement).toBe(view.dom);
    expect(selectedImage(view.state)).not.toBeNull();
  });

  it('asks for a description, and saves it with Enter', async () => {
    const { select, click, host, press, submit, attrs, view } = await open();
    await select();
    await click('Describe image');
    const field = () => host.querySelector('textarea')!;
    expect(document.activeElement).toBe(field());
    field().value = 'A cat';
    await press(field(), 'Enter');
    expect(attrs()['alt']).toBe('A cat');
    expect(document.activeElement).toBe(view.dom);
    await click('Describe image');
    expect(field().value).toBe('A cat');
    field().value = 'A dog';
    await press(field(), 'Escape');
    expect(attrs()['alt']).toBe('A cat');
    await click('Describe image');
    field().value = '';
    await submit();
    expect(attrs()['alt']).toBeNull();
  });

  it('puts the cursor in the caption, and deletes', async () => {
    const { select, click, view } = await open();
    await select();
    await click('Caption');
    expect(view.state.selection.$from.parent.type.name).toBe('caption');
    await select();
    await click('Delete image');
    expect(view.state.doc.childCount).toBe(1);
  });

  it('asks which image to add, from the web', async () => {
    const { service, stable, host, submit, sent, view } = await open();
    view.dispatch(view.state.tr.setSelection(TextSelection.create(view.state.doc, 3)));
    service.run(addImage);
    await stable();
    expect(document.activeElement!.textContent!.trim()).toBe('Choose from this device');
    expect(host.querySelector<HTMLInputElement>('[type="file"]')!.accept).toBe(
      'image/png,image/gif',
    );
    const field = host.querySelector<HTMLInputElement>('[type="text"]')!;
    field.value = 'not an address';
    await submit();
    expect(host.querySelector('[role="alert"]')!.textContent).toContain('Enter the address');
    expect(field.getAttribute('aria-invalid')).toBe('true');
    expect(sent).toEqual([]);
    field.value = 'example.com/a.png';
    await submit();
    expect(sent).toEqual(['https://example.com/a.png']);
    expect(host.querySelector('form')).toBeNull();
    expect(document.activeElement).toBe(view.dom);
  });

  it('adds the files that were chosen', async () => {
    const { service, stable, host, sent, view } = await open();
    service.run(addImage);
    await stable();
    const input = host.querySelector<HTMLInputElement>('[type="file"]')!;
    const files = [new File(['a'], 'a.png', { type: 'image/png' })];
    Object.defineProperty(input, 'files', { value: files });
    input.dispatchEvent(new Event('change'));
    await stable();
    expect(sent).toEqual(files);
    expect(view.state.doc.childCount).toBe(4);
  });

  it('stops asking with Esc, and with a press elsewhere', async () => {
    const { service, stable, host, press, view } = await open();
    service.run(addImage);
    await stable();
    await press(host.querySelector('input')!, 'Escape');
    expect(isAddingImage(view.state)).toBe(false);
    expect(document.activeElement).toBe(view.dom);
    service.run(addImage);
    await stable();
    document.body.dispatchEvent(new Event('pointerdown', { bubbles: true }));
    await stable();
    expect(isAddingImage(view.state)).toBe(false);
  });

  it('goes first to the buttons of an image that did not arrive', async () => {
    const { service, stable, view, press, host } = await open();
    service.run(addImage);
    await stable();
    host.querySelector<HTMLInputElement>('[type="text"]')!.value = 'example.com/a.png';
    host.querySelector('form')!.dispatchEvent(new Event('submit', { cancelable: true }));
    await stable();
    const pos = view.state.doc.content.size - 4;
    view.dispatch(view.state.tr.setSelection(NodeSelection.create(view.state.doc, pos)));
    await stable();
    await press(view.dom, 'Tab');
    expect(document.activeElement!.textContent).toBe('Try again');
  });
});

describe('toWebAddress', () => {
  it('reads addresses as people write them', () => {
    expect(toWebAddress(' example.com/a b.png ')).toBeNull();
    expect(toWebAddress(' example.com/a.png ')).toBe('https://example.com/a.png');
    expect(toWebAddress('http://example.com')).toBe('http://example.com/');
    for (const other of [
      '',
      'cat',
      'javascript:alert(1)',
      'data:image/png,a',
      'ftp://example.com/a.png',
    ]) {
      expect(toWebAddress(other)).toBeNull();
    }
  });
});
