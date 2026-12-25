import {
  afterRenderEffect,
  ApplicationRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  deleteImage,
  editCaption,
  imagesKey,
  insertImages,
  isAddingImage,
  resizeImage,
  selectedImage,
  setImageDescription,
  setImageWidth,
  stopAddingImage,
  viewImage,
  type EditorService,
} from '@nib0-ui/editor/core';
import { MAX_ALT_LENGTH } from '@nib0-ui/model';
import type { Command } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { BUTTON_STYLES } from './button-styles';
import { showSelection } from './kept-selection';
import { visibleArea } from './visible-area';

/** Between the tools and the image, and the edges. */
const GAP = 8;
const FORM_WIDTH = 320;

interface Tool {
  readonly label: string;
  readonly icon: string;
  /** Missing for the one that opens the field for a description. */
  readonly command?: Command;
  /** The focus stays here, to press again. */
  readonly stays?: boolean;
}

const TOOLS: readonly Tool[] = [
  { label: 'Make smaller', icon: 'M5 12h14', command: resizeImage(-1), stays: true },
  { label: 'Make larger', icon: 'M5 12h14M12 5v14', command: resizeImage(1), stays: true },
  {
    label: 'Original size',
    icon: 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8M3 3v5h5',
    command: setImageWidth(null),
    stays: true,
  },
  {
    label: 'Describe image',
    icon: 'M7.9 20A9 9 0 1 0 4 16.1L2 22zM8 10h8M8 14h5',
  },
  {
    label: 'Caption',
    icon: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM7 13h4M15 13h2M7 17h2M13 17h4',
    command: editCaption,
  },
  {
    label: 'View larger',
    icon: 'M15 3h6v6M21 3l-7 7M3 21l7-7M9 21H3v-6',
    command: viewImage,
  },
  {
    label: 'Delete image',
    icon: 'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6',
    command: deleteImage,
  },
];

let count = 0;

/**
 * The question which image to add, and tools beside the selected image: its size,
 * description and caption. With the keyboard, Tab goes to them from the image.
 */
@Component({
  selector: 'nib-image-tools',
  template: `
    @if (mode() === 'add') {
      <form role="dialog" [attr.aria-labelledby]="id + '-title'" (submit)="addAddress($event)">
        <h2 [id]="id + '-title'">Add an image</h2>
        <button #first type="button" class="wide" (click)="picker.click()">
          Choose from this device
        </button>
        <input
          #picker
          type="file"
          hidden
          multiple
          [accept]="types()"
          (change)="addFiles(picker.files)"
        />
        <label [for]="id">Or its web address</label>
        <input
          #field
          type="text"
          inputmode="url"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          [id]="id"
          [attr.aria-invalid]="problem() ? true : null"
          [attr.aria-describedby]="problem() ? id + '-problem' : null"
          (input)="problem.set(false)"
        />
        @if (problem()) {
          <p role="alert" [id]="id + '-problem'">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 8v4M12 16h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0" />
            </svg>
            Enter the address of an image, such as example.com/photo.jpg.
          </p>
        }
        <div class="row">
          <button type="button" class="wide" (click)="close(true)">Cancel</button>
          <button type="submit" class="wide main">Add image</button>
        </div>
      </form>
    } @else if (mode() === 'describe') {
      <form role="dialog" aria-label="Describe image" (submit)="describe($event)">
        <label [for]="id">What does the image show?</label>
        <textarea
          #field
          rows="3"
          [id]="id"
          [attr.aria-describedby]="id + '-hint'"
          [maxLength]="maxLength"
          [value]="image()?.node?.attrs?.['alt'] ?? ''"
          (keydown.enter)="describe($event)"
        ></textarea>
        <small [id]="id + '-hint'">Screen readers read this to people who can't see it.</small>
        <div class="row">
          <button type="button" class="wide" (click)="close(true)">Cancel</button>
          <button type="submit" class="wide main">Save</button>
        </div>
      </form>
    } @else if (mode() === 'tools') {
      <!-- A press here must not take the focus from the text. -->
      <div class="tools" role="toolbar" aria-label="Image">
        @for (tool of tools(); track tool.label) {
          <button
            type="button"
            tabindex="-1"
            [title]="tool.label"
            [attr.aria-label]="tool.label"
            [attr.aria-disabled]="tool.applies ? null : true"
            (mousedown)="$event.preventDefault()"
            (keydown)="moveOn($event)"
            (click)="use(tool, $event)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="tool.icon" /></svg>
          </button>
        }
      </div>
    }
  `,
  styles: [
    BUTTON_STYLES,
    `
      :host {
        position: fixed;
        /* Below the lists of the toolbar. */
        z-index: calc(var(--nib-layer-menu) - 1);
        /* Not less when it is near the right side: it moves to the left then. */
        width: max-content;
        box-sizing: border-box;
        border: 1px solid var(--nib-line);
        border-radius: var(--nib-radius-surface);
        background: var(--nib-page);
        box-shadow: var(--nib-shadow-menu);
        color: var(--nib-text);
        font: var(--text-ui-body);
      }
      /* Drawn, because its size decides its place, and its first control has the focus already. */
      :host(.unplaced) {
        opacity: 0;
        pointer-events: none;
      }
      .tools {
        display: flex;
        flex-wrap: wrap;
        padding: var(--nib-space-1);
      }
      form {
        display: grid;
        gap: var(--nib-space-2);
        padding: var(--nib-space-3);
      }
      h2 {
        margin: 0;
        font: var(--text-ui-strong);
      }
      label {
        margin-top: var(--nib-space-1);
      }
      small {
        color: var(--nib-muted);
        font: var(--text-ui-small);
      }
      input,
      textarea {
        box-sizing: border-box;
        width: 100%;
        height: 36px;
        margin: 0;
        padding: 0 var(--nib-space-2);
        border: 1px solid var(--nib-control);
        border-radius: var(--nib-radius-control);
        background: var(--nib-page);
        color: var(--nib-text);
        font: var(--text-ui-body);
      }
      textarea {
        height: auto;
        padding: var(--nib-space-2);
        resize: vertical;
      }
      input[aria-invalid] {
        border: 2px solid var(--nib-danger);
      }
      p {
        display: flex;
        gap: var(--nib-space-1);
        margin: 0;
        color: var(--nib-danger);
        font: var(--text-ui-small);
      }
      .row {
        display: flex;
        justify-content: flex-end;
        gap: var(--nib-space-2);
        margin-top: var(--nib-space-1);
      }
      .wide {
        width: auto;
        padding: 0 var(--nib-space-3);
        border: 1px solid var(--nib-control);
        font: var(--text-ui-strong);
      }
      .main {
        border-color: transparent;
        background: var(--nib-accent);
        color: var(--nib-on-accent);
      }
      .main:hover {
        background: var(--nib-accent-hover);
      }
      :is(input, textarea, .wide):focus-visible {
        outline: 2px solid var(--nib-accent-text);
        outline-offset: 2px;
      }
      @media (pointer: coarse), (width < 768px) {
        input {
          height: var(--nib-size-touch);
        }
        :is(input, textarea) {
          font: var(--text-ui-input);
        }
        .wide {
          width: auto;
        }
      }
      /* All in one row on the narrowest phones. */
      @media (width < 360px) {
        .tools {
          padding-inline: 0;
        }
      }
      @media print {
        :host {
          display: none;
        }
      }
    `,
  ],
  host: {
    '[class.unplaced]': '!mode() || !place()',
    '[style.top.px]': 'place()?.top',
    '[style.left.px]': 'place()?.left',
    '[style.width.px]': 'isForm() ? place()?.width : null',
    '[style.max-width.px]': 'place()?.width',
    '(keydown.escape)': 'close(true)',
    '(document:focusin)': 'focusMoved($event)',
  },
})
export class ImageTools {
  /** The `service` of the `<nib-editor>` these tools belong to. */
  readonly service = input<EditorService | null | undefined>();

  protected readonly id = `nib-image-${++count}`;
  protected readonly maxLength = MAX_ALT_LENGTH;
  protected readonly problem = signal(false);
  protected readonly place = signal<{ top: number; left: number; width: number } | null>(null);

  /** The focus is in the text or in these tools. */
  private readonly focused = signal(false);
  private readonly describes = signal(false);

  protected readonly image = computed(
    () => {
      const state = this.service()?.state();
      return state ? selectedImage(state) : null;
    },
    { equal: (a, b) => a === b || (a?.pos === b?.pos && a?.node === b?.node) },
  );
  protected readonly mode = computed<'add' | 'describe' | 'tools' | null>(() => {
    const service = this.service();
    const state = service?.state();
    if (!state || service?.readOnly()) return null;
    if (isAddingImage(state)) return 'add';
    if (!this.image()) return null;
    if (this.describes()) return 'describe';
    return this.focused() ? 'tools' : null;
  });
  protected readonly isForm = computed(() => this.mode() === 'add' || this.mode() === 'describe');
  protected readonly tools = computed(() => {
    const service = this.service();
    if (this.mode() !== 'tools' || !service) return [];
    return TOOLS.map((tool) => ({ ...tool, applies: !tool.command || service.can(tool.command) }));
  });
  protected readonly types = computed(() => {
    const state = this.service()?.state();
    return (state && imagesKey.getState(state)?.uploads.store.types.join()) ?? '';
  });

  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild<ElementRef<HTMLInputElement | HTMLTextAreaElement>>('field');
  private readonly first = viewChild<ElementRef<HTMLElement>>('first');

  constructor() {
    effect((onCleanup) => {
      const dom = this.service()?.view()?.dom;
      if (!dom) return;
      const stop = new AbortController();
      this.focused.set(dom.contains(document.activeElement));
      dom.addEventListener(
        'keydown',
        (event) => {
          const { key, shiftKey, defaultPrevented, target } = event;
          if (key !== 'Tab' || shiftKey || defaultPrevented || target !== dom) return;
          const image = untracked(this.image);
          const view = untracked(this.service)?.view();
          if (!image || !view) return;
          this.app.tick();
          // An image that didn't arrive has buttons of its own.
          const block = view.nodeDOM(image.pos) as HTMLElement | null;
          const own = block?.querySelector<HTMLElement>(
            '[data-controls]:not([hidden]) button:not([hidden])',
          );
          const next = own ?? this.host.querySelector<HTMLElement>('.tools > button');
          if (!next) return;
          event.preventDefault();
          next.focus();
        },
        { signal: stop.signal },
      );
      onCleanup(() => stop.abort());
    });
    effect(() => {
      if (!this.image()) this.describes.set(false);
    });

    // After they are drawn, because their size matters.
    afterRenderEffect((onCleanup) => {
      const view = this.service()?.view();
      const mode = this.mode();
      this.image();
      if (!view || !mode) return this.place.set(null);
      const move = () => this.place.set(findPlace(view, this.host));
      move();
      let frame = requestAnimationFrame(move);
      const later = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(move);
      };
      const stop = new AbortController();
      const { signal } = stop;
      window.addEventListener('scroll', later, { signal, capture: true });
      window.addEventListener('resize', later, { signal });
      window.visualViewport?.addEventListener('resize', later, { signal });
      // The image is drawn, or gets its size, after the text.
      view.dom.addEventListener('load', later, { signal, capture: true });
      if (mode !== 'tools') {
        const outside = ({ target }: Event) => {
          if (!this.host.contains(target as Node)) this.close(false);
        };
        document.addEventListener('pointerdown', outside, { signal, capture: true });
      }
      onCleanup(() => {
        cancelAnimationFrame(frame);
        stop.abort();
      });
    });

    afterRenderEffect((onCleanup) => {
      const target = (this.first() ?? this.field())?.nativeElement;
      const view = untracked(() => this.service()?.view());
      if (!target || !view) return;
      // A selected image has its outline, and nothing may cover what is described.
      if (!untracked(this.image)) onCleanup(showSelection(view));
      target.focus({ preventScroll: true });
    });
  }

  protected addFiles(files: FileList | null): void {
    if (!files?.length) return;
    this.service()?.run(insertImages([...files]));
    this.service()?.focus();
  }

  protected addAddress(event: Event): void {
    event.preventDefault();
    const address = toWebAddress(this.field()?.nativeElement.value ?? '');
    if (!address) {
      this.problem.set(true);
      this.field()?.nativeElement.focus();
      return;
    }
    this.service()?.run(insertImages([address]));
    this.service()?.focus();
  }

  protected describe(event: Event): void {
    event.preventDefault();
    this.service()?.run(setImageDescription(this.field()?.nativeElement.value ?? ''));
    this.close(true);
  }

  protected use({ command, applies, stays }: Tool & { applies: boolean }, event: MouseEvent): void {
    if (!applies) return;
    if (!command) return this.describes.set(true);
    const service = this.service();
    service?.run(command);
    // A click with the mouse has a count, a key press has none.
    if ((!stays || event.detail > 0) && command !== viewImage) service?.focus();
  }

  /** Between the tools, and back to the text. */
  protected moveOn(event: KeyboardEvent): void {
    const { key, shiftKey, ctrlKey, altKey, metaKey } = event;
    if (ctrlKey || altKey || metaKey) return;
    const all = [...this.host.querySelectorAll<HTMLElement>('.tools > button')];
    const at = all.indexOf(event.target as HTMLElement);
    const next = {
      ArrowRight: (at + 1) % all.length,
      ArrowLeft: (at - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[key];
    if (next !== undefined) {
      event.preventDefault();
      all[next].focus();
    } else if (key === 'Tab') {
      event.preventDefault();
      if (shiftKey || at === all.length - 1) this.service()?.focus();
      else all[at + 1].focus();
    }
  }

  protected close(focusText: boolean): void {
    this.problem.set(false);
    this.describes.set(false);
    this.service()?.run(stopAddingImage);
    if (focusText) this.service()?.focus();
  }

  protected focusMoved({ target }: Event): void {
    const dom = this.service()?.view()?.dom;
    this.focused.set(this.host.contains(target as Node) || !!dom?.contains(target as Node));
  }
}

/** As people type or copy it: "https://" may be missing. */
export function toWebAddress(text: string): string | null {
  const value = text.trim();
  if (!value || /\s/.test(value)) return null;
  try {
    const url = new URL(/^[a-z][a-z\d+.-]*:/i.test(value) ? value : `https://${value}`);
    const isWeb = url.protocol === 'https:' || url.protocol === 'http:';
    return isWeb && url.hostname.includes('.') ? url.href : null;
  } catch {
    return null;
  }
}

/**
 * For the selected image: the tools above it, and the question about it where it doesn't
 * cover it, as long as there is room. For a new image: at the cursor.
 */
function findPlace(view: EditorView, host: HTMLElement) {
  const { state } = view;
  const area = visibleArea(view.dom);
  const isForm = !!host.querySelector('form');
  const edge = isForm ? GAP : GAP / 2;
  const most = area.right - area.left - 2 * edge;
  const width = isForm ? Math.min(FORM_WIDTH, most) : most;
  const own = isForm ? width : host.offsetWidth;
  const height = host.offsetHeight;
  const [first, last] = [area.top + edge, area.bottom - edge - height];
  const inside = (left: number) =>
    Math.max(area.left + edge, Math.min(left, area.right - edge - own));

  const image = isAddingImage(state) ? null : selectedImage(state);
  const block = image && (view.nodeDOM(image.pos) as HTMLElement | null);
  const box = block?.firstElementChild?.getBoundingClientRect();
  if (!box) {
    const at = view.coordsAtPos(state.selection.to);
    const [above, below] = [at.top - GAP - height, at.bottom + GAP / 2];
    const top = below <= last || above < first ? below : above;
    return { top: Math.max(first, Math.min(top, last)), left: inside(at.left), width };
  }
  const isInSight = box.bottom > area.top && box.top < area.bottom;
  if (!isInSight && !isForm) return null;
  const beside = box.right + GAP;
  if (isForm && beside + own <= area.right - edge) {
    return { top: Math.max(first, Math.min(box.top, last)), left: beside, width };
  }
  const [above, below] = [box.top - GAP - height, box.bottom + GAP];
  const free = (isForm ? [below, above] : [above, below]).find(
    (top) => top >= first && top <= last,
  );
  // It is higher than what is in sight, so they have to be on it.
  const top = free ?? (isForm ? last : Math.max(first, Math.min(box.top + GAP, last)));
  return { top: Math.max(first, top), left: inside(box.left), width };
}
