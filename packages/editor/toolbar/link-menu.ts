import {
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
  editLink,
  isEditingLink,
  linkAt,
  removeLink,
  setLink,
  stopEditingLink,
  type EditorService,
} from '@nib0-ui/editor/core';
import { toSafeHref } from '@nib0-ui/model';
import type { EditorView } from 'prosemirror-view';
import { showSelection } from './kept-selection';
import { visibleArea } from './visible-area';

/** Between the menu and the edges. Half of it is between the menu and the text. */
const GAP = 8;
const WIDTH = 320;
let menus = 0;

/**
 * The link at the cursor, with ways to open, change and remove it. Ctrl+K and the
 * toolbar's button show a field for the address instead.
 */
@Component({
  selector: 'nib-link-menu',
  template: `
    @if (mode() === 'edit') {
      <form
        role="dialog"
        [attr.aria-label]="link() ? 'Change link' : 'Add link'"
        (submit)="save($event)"
      >
        <label [for]="id">Link address</label>
        <input
          #field
          type="text"
          inputmode="url"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          [id]="id"
          [value]="link()?.href ?? ''"
          [attr.aria-invalid]="problem() ? true : null"
          [attr.aria-describedby]="problem() ? id + '-problem' : null"
          (input)="problem.set(false)"
        />
        @if (problem()) {
          <p role="alert" [id]="id + '-problem'">
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path d="M12 8v4M12 16h.01M22 12a10 10 0 1 1-20 0 10 10 0 0 1 20 0" />
            </svg>
            Enter a web or email address, such as example.com.
          </p>
        }
        <div class="row">
          @if (link(); as link) {
            <a
              class="icon"
              target="_blank"
              rel="noopener noreferrer"
              aria-label="Open link"
              title="Open link"
              [href]="link.href"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.open" /></svg>
            </a>
            <button
              type="button"
              class="icon"
              aria-label="Remove link"
              title="Remove link"
              (click)="remove()"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.remove" /></svg>
            </button>
          }
          <button type="submit" class="main">Save link</button>
        </div>
      </form>
    } @else if (mode() === 'view') {
      <!-- A press here must not take the focus from the text. -->
      <div class="row" role="group" aria-label="Link" (mousedown)="$event.preventDefault()">
        <a
          class="address"
          target="_blank"
          rel="noopener noreferrer"
          [href]="link()!.href"
          [title]="link()!.href"
          >{{ link()!.href }}</a
        >
        <button
          type="button"
          class="icon"
          aria-label="Change link"
          title="Change link"
          (click)="edit()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.edit" /></svg>
        </button>
        <button
          type="button"
          class="icon"
          aria-label="Remove link"
          title="Remove link"
          (click)="remove()"
        >
          <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icons.remove" /></svg>
        </button>
      </div>
    }
  `,
  styles: `
    :host {
      position: fixed;
      /* Below the lists of the toolbar. */
      z-index: calc(var(--nib-layer-menu) - 1);
      box-sizing: border-box;
      border: 1px solid var(--nib-line);
      border-radius: var(--nib-radius-surface);
      background: var(--nib-page);
      box-shadow: var(--nib-shadow-menu);
      color: var(--nib-text);
      font: var(--text-ui-body);
    }
    :host(.unplaced) {
      visibility: hidden;
    }
    form {
      display: grid;
      gap: var(--nib-space-1);
      padding: var(--nib-space-3);
    }
    label {
      font: var(--text-ui-strong);
    }
    input {
      box-sizing: border-box;
      width: 100%;
      height: 36px;
      padding: 0 var(--nib-space-2);
      border: 1px solid var(--nib-control);
      border-radius: var(--nib-radius-control);
      background: var(--nib-page);
      color: var(--nib-text);
      font: var(--text-ui-body);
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
      align-items: center;
      gap: var(--nib-space-1);
    }
    form .row {
      margin-top: var(--nib-space-2);
    }
    div.row[role] {
      padding: var(--nib-space-1);
    }
    .address {
      flex: 1;
      min-width: 0;
      padding: 0 var(--nib-space-2);
      overflow: hidden;
      color: var(--nib-accent-text);
      text-overflow: ellipsis;
      text-underline-offset: 3px;
      white-space: nowrap;
    }
    button,
    .icon {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      height: var(--nib-size-control);
      padding: 0;
      border: 0;
      border-radius: var(--nib-radius-control);
      background: transparent;
      color: var(--nib-text);
      cursor: pointer;
    }
    .icon {
      width: var(--nib-size-control);
    }
    .icon:hover {
      background: var(--nib-hover);
    }
    .main {
      margin-left: auto;
      padding: 0 var(--nib-space-3);
      background: var(--nib-accent);
      color: var(--nib-on-accent);
      font: var(--text-ui-strong);
    }
    .main:hover {
      background: var(--nib-accent-hover);
    }
    :is(input, button, a):focus-visible {
      outline: 2px solid var(--nib-accent-text);
      outline-offset: 2px;
    }
    svg {
      flex: none;
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
    }
    @media (pointer: coarse), (width < 768px) {
      input,
      button {
        height: var(--nib-size-touch);
      }
      input {
        font: var(--text-ui-input);
      }
      .icon {
        width: var(--nib-size-touch);
        height: var(--nib-size-touch);
      }
      .address {
        line-height: var(--nib-size-touch);
      }
    }
  `,
  host: {
    '[class.unplaced]': '!mode() || !place()',
    '[style.top.px]': 'place()?.top',
    '[style.left.px]': 'place()?.left',
    '[style.width.px]': 'place()?.width',
    '(keydown.escape)': 'close(); service()?.focus()',
    '(focusout)': 'left($event)',
  },
})
export class LinkMenu {
  /** The `service` of the `<nib-editor>` this menu belongs to. */
  readonly service = input<EditorService | null | undefined>();

  protected readonly id = `nib-link-${++menus}`;
  protected readonly problem = signal(false);
  protected readonly place = signal<{ top: number; left: number; width: number } | null>(null);
  protected readonly icons = {
    open: 'M15 3h6v6M10 14 21 3M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6',
    edit: 'M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5zM15 5l4 4',
    remove:
      'M18.84 12.25l1.72-1.71a5 5 0 0 0-.12-7.07 5 5 0 0 0-6.95 0l-1.72 1.71M5.17 11.75l-1.71 1.71a5 5 0 0 0 .12 7.07 5 5 0 0 0 6.95 0l1.71-1.71M8 2v3M2 8h3M16 19v3M19 16h3',
  };

  /** The focus is in the text or in this menu. */
  private readonly focused = signal(false);
  /** Closed with Esc. It stays closed until the cursor is at another link. */
  private readonly dismissed = signal<string | null>(null);

  protected readonly link = computed(
    () => {
      const state = this.service()?.state();
      return state ? linkAt(state) : null;
    },
    { equal: (a, b) => a === b || (a?.from === b?.from && a?.to === b?.to && a?.href === b?.href) },
  );
  protected readonly mode = computed<'edit' | 'view' | null>(() => {
    const service = this.service();
    const state = service?.state();
    if (!state || service?.readOnly()) return null;
    if (isEditingLink(state)) return 'edit';
    const link = this.link();
    if (!link || !state.selection.empty || !this.focused()) return null;
    return link.href === this.dismissed() ? null : 'view';
  });

  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    effect((onCleanup) => {
      const dom = this.service()?.view()?.dom;
      if (!dom) return;
      const stop = new AbortController();
      const { signal } = stop;
      this.focused.set(dom.contains(document.activeElement));
      dom.addEventListener('focus', () => this.focused.set(true), { signal });
      dom.addEventListener('blur', (event) => this.left(event), { signal });
      dom.addEventListener(
        'keydown',
        ({ key }) => {
          if (key === 'Escape') this.dismissed.set(untracked(this.link)?.href ?? null);
          // The field takes the focus before the next key, or that would replace the selected text.
          else if (untracked(this.mode) === 'edit' && !untracked(this.field)) this.app.tick();
        },
        { signal },
      );
      onCleanup(() => stop.abort());
    });
    effect(() => {
      if (!this.link()) this.dismissed.set(null);
    });

    effect((onCleanup) => {
      const view = this.service()?.view();
      const mode = this.mode();
      this.link();
      if (!view || !mode) return;
      const move = () => this.place.set(findPlace(view, this.host.offsetHeight));
      // Its height is known once it is drawn.
      const drawn = requestAnimationFrame(move);
      move();
      const stop = new AbortController();
      const { signal } = stop;
      window.addEventListener('scroll', move, { signal, capture: true });
      window.addEventListener('resize', move, { signal });
      window.visualViewport?.addEventListener('resize', move, { signal });
      if (mode === 'edit') {
        const outside = ({ target }: Event) => {
          if (!this.host.contains(target as Node)) this.close();
        };
        document.addEventListener('pointerdown', outside, { signal, capture: true });
      }
      onCleanup(() => {
        cancelAnimationFrame(drawn);
        stop.abort();
      });
    });

    effect((onCleanup) => {
      const field = this.field()?.nativeElement;
      const view = untracked(() => this.service()?.view());
      if (!field || !view) return;
      onCleanup(showSelection(view));
      field.focus({ preventScroll: true });
      field.select();
    });
  }

  protected edit(): void {
    this.service()?.run(editLink);
  }

  protected save(event: Event): void {
    event.preventDefault();
    const value = this.field()?.nativeElement.value.trim() ?? '';
    if (!value && this.link()) return this.remove();
    const href = toSafeHref(value);
    if (!href) {
      this.problem.set(true);
      this.field()?.nativeElement.focus();
      return;
    }
    const service = this.service();
    service?.run(setLink(href));
    service?.focus();
  }

  protected remove(): void {
    const service = this.service();
    service?.run(removeLink);
    service?.focus();
  }

  protected close(): void {
    this.problem.set(false);
    this.service()?.run(stopEditingLink);
  }

  /** Not when the person only looks up the address in another window. */
  protected left({ relatedTarget }: FocusEvent): void {
    const to = relatedTarget as Node | null;
    const dom = this.service()?.view()?.dom;
    if (this.host.contains(to)) return;
    if (!dom?.contains(to)) this.focused.set(false);
    if (to && untracked(this.mode) === 'edit') this.close();
  }
}

/** Below the link or the selected text, or above it when there is no room. */
function findPlace(view: EditorView, height: number) {
  const { from, to } = linkAt(view.state) ?? view.state.selection;
  const first = view.coordsAtPos(from, 1);
  const last = view.coordsAtPos(to, -1);
  const area = visibleArea(view.dom);
  if (last.bottom <= area.top || first.top >= area.bottom) return null;
  const width = Math.min(WIDTH, area.right - area.left - 2 * GAP);
  const below = last.bottom + GAP / 2;
  const above = first.top - GAP / 2 - height;
  const fits = below + height + GAP <= area.bottom || above < area.top;
  return {
    top: fits ? Math.min(below, area.bottom - height - GAP) : above,
    left: Math.max(area.left + GAP, Math.min(first.left, area.right - GAP - width)),
    width,
  };
}
