import { Component, effect, ElementRef, inject, input, signal, untracked } from '@angular/core';
import type { EditorService } from '@nib0-ui/editor/core';
import { AllSelection, TextSelection, type EditorState } from 'prosemirror-state';
import type { EditorView } from 'prosemirror-view';
import { Toolbar } from './toolbar';

const SETTLE_MS = 150;
/** Between the menu and the text, and between the menu and the edges. */
const GAP = 8;

/**
 * The text formats, above the selected text. It appears when the selection has
 * settled, and never on touch screens, where the phone shows its own menu.
 */
@Component({
  selector: 'nib-floating-menu',
  imports: [Toolbar],
  template: ` <nib-toolbar label="Selected text" [groups]="['marks']" [service]="service()" /> `,
  styles: `
    /* Always there, so that its size is known before it is shown. */
    :host {
      position: fixed;
      z-index: var(--nib-layer-menu);
      top: 0;
      left: 0;
      visibility: hidden;
    }
    :host(.shown) {
      visibility: visible;
    }
    nib-toolbar {
      height: auto;
      padding: var(--nib-space-1);
      border: 1px solid var(--nib-line);
      border-radius: var(--nib-radius-surface);
      background: var(--nib-page);
      box-shadow: var(--nib-shadow-menu);
    }
  `,
  host: {
    '[class.shown]': 'place() !== null',
    '[style.top.px]': 'place()?.top',
    '[style.left.px]': 'place()?.left',
    // A press beside a button must not take the focus from the text either.
    '(mousedown)': '$event.preventDefault()',
    '(keydown.escape)': 'dismiss(); service()?.focus()',
    '(focusout)': 'left($event)',
  },
})
export class FloatingMenu {
  /** The `service` of the `<nib-editor>` this menu belongs to. */
  readonly service = input<EditorService | null | undefined>();

  protected readonly place = signal<{ top: number; left: number } | null>(null);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private timer?: ReturnType<typeof setTimeout>;
  private before: EditorState | null = null;
  /** The mouse button is down, so the selection may still change. */
  private pressed = false;
  /** Closed with Esc. It stays closed until something else is selected. */
  private dismissed = false;

  constructor() {
    effect((onCleanup) => {
      const view = this.service()?.view();
      if (!view) return;
      const stop = new AbortController();
      const { signal } = stop;
      view.dom.addEventListener(
        'pointerdown',
        () => {
          this.pressed = true;
          this.hide();
        },
        { signal },
      );
      for (const type of ['pointerup', 'pointercancel']) {
        window.addEventListener(type, () => this.released(), { signal });
      }
      view.dom.addEventListener('focus', () => this.showSoon(), { signal });
      view.dom.addEventListener('blur', (event) => this.left(event), { signal });
      view.dom.addEventListener(
        'keydown',
        (event) => {
          if (event.key === 'Escape') this.dismiss();
        },
        { signal },
      );
      // Scrolling doesn't bubble, so this listens on the way down.
      window.addEventListener('scroll', () => this.move(), { signal, capture: true });
      window.addEventListener('resize', () => this.move(), { signal });
      onCleanup(() => {
        stop.abort();
        this.pressed = this.dismissed = false;
        this.hide();
      });
    });

    effect(() => {
      const state = this.service()?.state() ?? null;
      const readOnly = this.service()?.readOnly();
      untracked(() => this.changed(state, !!readOnly));
    });
  }

  protected dismiss(): void {
    this.dismissed = true;
    this.hide();
  }

  protected left({ relatedTarget }: FocusEvent): void {
    const to = relatedTarget as Node | null;
    if (!this.host.contains(to) && !this.service()?.view()?.dom.contains(to)) this.hide();
  }

  private changed(state: EditorState | null, readOnly: boolean): void {
    const { before } = this;
    this.before = state;
    if (!state || readOnly || !hasText(state)) {
      this.dismissed = false;
      this.hide();
    } else if (!before || state.doc !== before.doc) {
      // Text was formatted, or someone else is typing. The same text stays selected.
      if (this.place()) this.move();
      else this.showSoon();
    } else if (!state.selection.eq(before.selection)) {
      this.dismissed = false;
      this.hide();
      this.showSoon();
    } else if (!this.place()) {
      this.showSoon();
    }
  }

  private released(): void {
    if (!this.pressed) return;
    this.pressed = false;
    this.showSoon();
  }

  private hide(): void {
    clearTimeout(this.timer);
    this.place.set(null);
  }

  private showSoon(): void {
    clearTimeout(this.timer);
    this.timer = setTimeout(() => {
      const service = this.service();
      const view = service?.view();
      if (!view || this.pressed || this.dismissed || service?.readOnly()) return;
      if (!hasText(view.state) || !view.hasFocus()) return;
      if (matchMedia('(pointer: coarse)').matches) return;
      this.place.set(this.findPlace(view));
    }, SETTLE_MS);
  }

  /** Follows the text while it is shown. */
  private move(): void {
    const view = this.service()?.view();
    if (this.place() && view) this.place.set(this.findPlace(view));
    // Scrolled out of sight before, and perhaps back in sight now.
    else if (view) this.showSoon();
  }

  private findPlace(view: EditorView): { top: number; left: number } | null {
    const { from, to } = textRange(view.state);
    const first = view.coordsAtPos(from, 1);
    const last = view.coordsAtPos(to, -1);
    const area = visibleArea(view.dom);
    if (last.bottom <= area.top || first.top >= area.bottom) return null;

    const { offsetWidth: width, offsetHeight: height } = this.host;
    const above = first.top - GAP - height;
    const below = last.bottom + GAP;
    let top = area.top + GAP;
    if (above >= area.top) top = above;
    else if (below + height <= area.bottom) top = below;

    const oneLine = last.top < first.bottom;
    const left = oneLine ? (first.left + last.right - width) / 2 : first.left;
    return { top, left: Math.max(area.left + GAP, Math.min(left, area.right - GAP - width)) };
  }
}

const hasText = ({ doc, selection }: EditorState) =>
  (selection instanceof TextSelection || selection instanceof AllSelection) &&
  doc.textBetween(selection.from, selection.to) !== '';

/** Ctrl+A also selects what is around the text, which has no place on the screen. */
const textRange = ({ doc, selection }: EditorState) =>
  selection instanceof AllSelection
    ? TextSelection.between(doc.resolve(0), doc.resolve(doc.content.size))
    : selection;

/** The part of the window in which the text scrolls. */
function visibleArea(element: HTMLElement) {
  const area = { top: 0, left: 0, right: innerWidth, bottom: innerHeight };
  for (let box = element.parentElement; box; box = box.parentElement) {
    if (!/auto|scroll/.test(getComputedStyle(box).overflowY)) continue;
    const rect = box.getBoundingClientRect();
    area.top = Math.max(area.top, rect.top);
    area.left = Math.max(area.left, rect.left);
    area.right = Math.min(area.right, rect.right);
    area.bottom = Math.min(area.bottom, rect.bottom);
  }
  return area;
}
