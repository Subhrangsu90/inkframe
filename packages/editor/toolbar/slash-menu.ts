import { Component, computed, effect, input, linkedSignal, signal, untracked } from '@angular/core';
import {
  closeSlashMenu,
  insertSlashItem,
  slashQuery,
  type EditorService,
  type SlashItem,
} from '@nib0-ui/editor/core';
import type { EditorView } from 'prosemirror-view';
import { MENU_STYLES } from './menu-styles';
import { visibleArea } from './visible-area';

/** Between the menu and the edges. Half of it is between the menu and the text. */
const GAP = 8;
const WIDTH = 300;
const MAX_HEIGHT = 360;
let menus = 0;

interface Place {
  readonly left: number;
  readonly width: number;
  readonly height: number;
  /** One of the two: the menu is below the text, or above it. */
  readonly top: number | null;
  readonly bottom: number | null;
}

/**
 * The blocks to insert, below a typed `/`. The focus stays in the text: what is
 * typed next searches the menu, and the arrow keys and Enter choose from it.
 */
@Component({
  selector: 'nib-slash-menu',
  template: `
    @if (place(); as place) {
      <div
        class="list"
        role="listbox"
        aria-label="Insert a block"
        [id]="id"
        [style.top.px]="place.top"
        [style.bottom.px]="place.bottom"
        [style.left.px]="place.left"
        [style.width.px]="place.width"
        [style.max-height.px]="place.height"
        (mousedown)="$event.preventDefault()"
      >
        <div class="title" aria-hidden="true">Insert</div>
        @for (item of items(); track item.name; let index = $index) {
          <!-- The keys are handled in the text, which keeps the focus. -->
          <!-- movement: Safari also reports a move when the list scrolls under a resting mouse. -->
          <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -->
          <div
            role="option"
            [id]="id + '-' + index"
            [class.at]="index === at()"
            [attr.aria-selected]="index === at()"
            (pointermove)="($event.movementX || $event.movementY) && at.set(index)"
            (click)="choose(item)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="item.icon" /></svg>
            <span
              >{{ item.label }}<small>{{ item.hint }}</small></span
            >
          </div>
        }
      </div>
    }
  `,
  styles: [
    MENU_STYLES,
    `
      .title {
        padding: var(--nib-space-2) var(--nib-space-2) var(--nib-space-1);
        color: var(--nib-muted);
        font: var(--text-ui-caption);
        font-weight: 600;
      }
      [role='option'] {
        gap: var(--nib-space-2);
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
      small {
        display: block;
        color: var(--nib-muted);
        font: var(--text-ui-caption);
      }
    `,
  ],
})
export class SlashMenu {
  /** The `service` of the `<nib-editor>` this menu belongs to. */
  readonly service = input<EditorService | null | undefined>();

  protected readonly id = `nib-slash-menu-${++menus}`;
  protected readonly place = signal<Place | null>(null);
  private readonly query = computed(() => {
    const service = this.service();
    const state = service?.state();
    return state && !service?.readOnly() ? slashQuery(state) : null;
  });
  private readonly search = computed(() => this.query()?.text.trim().toLowerCase() ?? null);
  /** The item that Enter chooses. The first one again when the search changes. */
  protected readonly at = linkedSignal({ source: this.search, computation: () => 0 });
  /** Those that fit here and match what is typed. With none the menu is hidden. */
  protected readonly items = computed(() => {
    const service = this.service();
    const search = this.search();
    if (!service || search === null) return [];
    return service
      .extensions()
      .flatMap(({ slashItems = [] }) => slashItems)
      .filter((item) => matches(item, search) && service.can(insertSlashItem(item)));
  });

  constructor() {
    effect(() => {
      const view = this.service()?.view();
      const query = this.query();
      const count = this.items().length;
      this.place.set(view && query && count ? findPlace(view, query.from) : null);
    });

    // From the start, not only once the menu is drawn: someone who types `/quote` and
    // Enter quickly can be faster than that. On the way down, before the editor sees them.
    effect((onCleanup) => {
      const view = this.service()?.view();
      if (!view) return;
      const stop = new AbortController();
      const { signal } = stop;
      document.addEventListener('keydown', (key) => this.press(key), { signal, capture: true });
      view.dom.addEventListener('blur', () => this.service()?.run(closeSlashMenu), { signal });
      onCleanup(() => stop.abort());
    });

    const isShown = computed(() => this.place() !== null);
    effect((onCleanup) => {
      const view = this.service()?.view();
      if (!view || !isShown()) return;
      const stop = new AbortController();
      const { signal } = stop;
      const move = () => {
        const query = untracked(this.query);
        if (query) this.place.set(findPlace(view, query.from));
      };
      const isInside = ({ target }: Event) =>
        target instanceof Element && target.closest(`#${this.id}`) !== null;
      window.addEventListener('scroll', (event) => isInside(event) || move(), {
        signal,
        capture: true,
      });
      window.addEventListener('resize', move, { signal });
      window.visualViewport?.addEventListener('resize', move, { signal });
      onCleanup(() => stop.abort());
    });

    // Screen readers read the chosen item although the focus is in the text.
    effect((onCleanup) => {
      const dom = this.service()?.view()?.dom;
      if (!dom || !isShown()) return;
      dom.setAttribute('aria-controls', this.id);
      dom.setAttribute('aria-activedescendant', `${this.id}-${this.at()}`);
      onCleanup(() => {
        dom.removeAttribute('aria-controls');
        dom.removeAttribute('aria-activedescendant');
      });
    });
  }

  protected choose(item: SlashItem): void {
    const service = this.service();
    service?.run(insertSlashItem(item));
    service?.focus();
  }

  private press(event: KeyboardEvent): void {
    const { ctrlKey, altKey, metaKey, shiftKey, isComposing } = event;
    if (ctrlKey || altKey || metaKey || shiftKey || isComposing) return;
    const view = this.service()?.view();
    const query = this.query();
    if (!view || !query || !this.items().length || !findPlace(view, query.from)) return;
    const last = this.items().length - 1;
    if (event.key === 'ArrowDown') this.moveTo(Math.min(this.at() + 1, last));
    else if (event.key === 'ArrowUp') this.moveTo(Math.max(this.at() - 1, 0));
    else if (event.key === 'Enter') this.choose(this.items()[Math.min(this.at(), last)]);
    else if (event.key === 'Escape') this.service()?.run(closeSlashMenu);
    else return;
    event.preventDefault();
    event.stopPropagation();
  }

  private moveTo(index: number): void {
    this.at.set(index);
    document.getElementById(`${this.id}-${index}`)?.scrollIntoView?.({ block: 'nearest' });
  }
}

/** Any word of the label or a keyword begins with it, or the label contains it. */
const matches = ({ label, keywords = [] }: SlashItem, search: string): boolean =>
  label.toLowerCase().includes(search) || keywords.some((word) => word.startsWith(search));

/** Below the `/`, or above it when there is more room. Null when it is scrolled away. */
function findPlace(view: EditorView, from: number): Place | null {
  const text = view.coordsAtPos(from, 1);
  const area = visibleArea(view.dom);
  if (text.bottom <= area.top || text.top >= area.bottom) return null;
  const below = area.bottom - text.bottom - GAP * 1.5;
  const above = text.top - area.top - GAP * 1.5;
  const isBelow = below >= MAX_HEIGHT || below >= above;
  const width = Math.min(WIDTH, area.right - area.left - 2 * GAP);
  return {
    left: Math.max(area.left + GAP, Math.min(text.left, area.right - GAP - width)),
    width,
    height: Math.min(MAX_HEIGHT, isBelow ? below : above),
    top: isBelow ? text.bottom + GAP / 2 : null,
    bottom: isBelow ? null : innerHeight - text.top + GAP / 2,
  };
}
