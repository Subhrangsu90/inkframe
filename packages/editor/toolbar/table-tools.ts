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
  addTableColumn,
  addTableRow,
  deleteTable,
  deleteTableColumns,
  deleteTableRows,
  goBesideTable,
  hasHeaderRow,
  resizeTableColumns,
  selectTablePart,
  toggleHeaderRow,
  type EditorService,
  type TablePart,
} from '@nib0-ui/editor/core';
import type { Command, EditorState } from 'prosemirror-state';
import { cellAround, CellSelection, selectedRect } from 'prosemirror-tables';
import type { EditorView } from 'prosemirror-view';
import { MENU_STYLES } from './menu-styles';
import { Popup } from './popup';
import { visibleArea } from './visible-area';

/** Between a handle and the table, and the edges. */
const GAP = 4;
/** How far the handle of a column reaches over the table, to leave the text above free. */
const OVERLAP = 7;
const WIDTH = 232;
/** How far the pointer can be from the table on its way to a handle. */
const REACH = 40;
/** There is no room beside the table on a phone, so one handle has everything. */
const COMPACT = '(pointer: coarse), (width < 768px)';

type HandleName = TablePart | 'all';
interface Handle {
  readonly name: HandleName;
  readonly top: number;
  readonly left: number;
}
interface Item {
  readonly label: string;
  /** For a part of which several can be selected: what it is called then. */
  readonly several?: string;
  readonly part: TablePart;
  readonly icon: string;
  readonly command: Command;
  readonly isActive?: (state: EditorState) => boolean;
  readonly deletes?: boolean;
}

const BIN =
  'M3 6h18M19 6v14a2 2 0 0 1-2 2H7a2 2 0 0 1-2-2V6M8 6V4a2 2 0 0 1 2-2h4a2 2 0 0 1 2 2v2M10 11v6M14 11v6';
const ITEMS: readonly Item[] = [
  {
    label: 'Insert row above',
    part: 'row',
    icon: 'M3 14h18v6H3zM12 10V4M9 7l3-3 3 3',
    command: addTableRow('above'),
  },
  {
    label: 'Insert row below',
    part: 'row',
    icon: 'M3 4h18v6H3zM12 14v6M9 17l3 3 3-3',
    command: addTableRow('below'),
  },
  {
    label: 'Insert column left',
    part: 'column',
    icon: 'M14 3v18h6V3zM10 12H4M7 9l-3 3 3 3',
    command: addTableColumn('left'),
  },
  {
    label: 'Insert column right',
    part: 'column',
    icon: 'M4 3v18h6V3zM14 12h6M17 9l3 3-3 3',
    command: addTableColumn('right'),
  },
  {
    label: 'Make column wider',
    part: 'column',
    icon: 'M7 8l-4 4 4 4M17 8l4 4-4 4M3 12h18',
    command: resizeTableColumns(1),
  },
  {
    label: 'Make column narrower',
    part: 'column',
    icon: 'M6 8l4 4-4 4M18 8l-4 4 4 4M2 12h8M14 12h8',
    command: resizeTableColumns(-1),
  },
  {
    label: 'Header row',
    part: 'table',
    icon: 'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 10h18M7 6.5h6',
    command: toggleHeaderRow,
    isActive: hasHeaderRow,
  },
  {
    label: 'Add text above',
    part: 'table',
    icon: 'M3 14h18v6H3zM3 5h18M3 9h10',
    command: goBesideTable('above'),
  },
  {
    label: 'Add text below',
    part: 'table',
    icon: 'M3 4h18v6H3zM3 15h18M3 19h10',
    command: goBesideTable('below'),
  },
  {
    label: 'Delete row',
    several: 'rows',
    part: 'row',
    icon: BIN,
    command: deleteTableRows,
    deletes: true,
  },
  {
    label: 'Delete column',
    several: 'columns',
    part: 'column',
    icon: BIN,
    command: deleteTableColumns,
    deletes: true,
  },
  { label: 'Delete table', part: 'table', icon: BIN, command: deleteTable, deletes: true },
];

let menus = 0;

/**
 * Handles beside the table with the pointer or the cursor, for the column, the row and
 * the whole table. Pressing one selects that part and opens a menu, so the toolbar then
 * works on all of it. With the keyboard, Esc and then Tab goes to them from the text.
 */
@Component({
  selector: 'nib-table-tools',
  template: `
    @for (handle of handles(); track handle.name) {
      <button
        type="button"
        class="handle"
        tabindex="-1"
        aria-haspopup="menu"
        [title]="names[handle.name]"
        [attr.data-part]="handle.name"
        [attr.aria-label]="names[handle.name]"
        [attr.aria-expanded]="open() === handle.name"
        [attr.aria-controls]="open() === handle.name ? id : null"
        [style.top.px]="handle.top"
        [style.left.px]="handle.left"
        (mousedown)="$event.preventDefault()"
        (click)="press(handle.name, $event)"
        (keydown)="moveOn($event)"
      >
        <span>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path [attr.d]="icons[handle.name]" />
          </svg>
        </span>
      </button>
    }
    @if (popup.place(); as place) {
      <div
        #menu
        class="list"
        role="menu"
        [id]="id"
        [attr.aria-label]="names[open()!]"
        [style.top.px]="place.top"
        [style.left.px]="place.left"
        [style.max-height.px]="place.height"
      >
        @for (item of items(); track item.label) {
          <button
            type="button"
            tabindex="-1"
            [class.deletes]="item.deletes"
            [attr.role]="item.isActive ? 'menuitemcheckbox' : 'menuitem'"
            [attr.aria-checked]="item.checked"
            [attr.aria-disabled]="item.applies ? null : true"
            (pointermove)="focusItem($event)"
            (click)="choose(item)"
            (keydown)="moveInMenu($event)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="item.icon" /></svg>
            {{ item.text }}
            @if (item.checked) {
              <svg class="check" viewBox="0 0 24 24" aria-hidden="true">
                <path d="M20 6 9 17l-5-5" />
              </svg>
            }
          </button>
        }
      </div>
    }
  `,
  styles: [
    MENU_STYLES,
    `
      button {
        display: flex;
        align-items: center;
        border: 0;
        border-radius: var(--nib-radius-control);
        background: transparent;
        color: var(--nib-text);
        cursor: pointer;
      }
      .handle {
        position: fixed;
        /* Below the lists of the toolbar. */
        z-index: calc(var(--nib-layer-menu) - 1);
        justify-content: center;
        width: 24px;
        height: 24px;
        padding: 0;
      }
      /* What is seen. The button around it is larger and easier to hit. */
      .handle span {
        box-sizing: border-box;
        display: flex;
        align-items: center;
        justify-content: center;
        width: 100%;
        height: 100%;
        border: 1px solid var(--nib-control);
        border-radius: var(--nib-radius-control);
        background: var(--nib-page);
      }
      .handle[data-part='column'] span {
        height: 14px;
      }
      .handle[data-part='row'] span {
        width: 14px;
      }
      .handle:hover span {
        background: var(--nib-hover);
      }
      .handle[aria-expanded='true'] span {
        background: var(--nib-accent-soft);
        color: var(--nib-accent-text);
      }
      .handle:focus-visible {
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
      .handle svg {
        width: 16px;
        height: 16px;
      }
      .handle:not([data-part='table'], [data-part='all']) path {
        stroke-width: 2.5;
      }
      .list {
        width: 232px;
      }
      .list button {
        box-sizing: border-box;
        gap: var(--nib-space-2);
        width: 100%;
        min-height: 32px;
        padding: 6px var(--nib-space-2);
        font: inherit;
        text-align: left;
      }
      .list button:focus {
        outline: none;
        background: var(--nib-hover);
      }
      .list button:focus-visible {
        outline: 2px solid var(--nib-accent-text);
        outline-offset: -2px;
      }
      .list .deletes {
        color: var(--nib-danger);
      }
      .list [aria-disabled] {
        opacity: 0.4;
        cursor: not-allowed;
      }
      .check {
        margin-left: auto;
        color: var(--nib-accent-text);
      }
      @media (pointer: coarse), (width < 768px) {
        .handle {
          width: var(--nib-size-touch);
          height: var(--nib-size-touch);
        }
        .list button {
          min-height: var(--nib-size-touch);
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
    '(document:focusin)': 'focusMoved($event)',
    '(document:pointermove)': 'pointerMoved($event)',
  },
})
export class TableTools {
  /** The `service` of the `<nib-editor>` these tools belong to. */
  readonly service = input<EditorService | null | undefined>();

  protected readonly id = `nib-table-menu-${++menus}`;
  protected readonly names: Record<HandleName, string> = {
    column: 'Column options',
    row: 'Row options',
    table: 'Table options',
    all: 'Table options',
  };
  private readonly tableIcon =
    'M5 3h14a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V5a2 2 0 0 1 2-2zM3 9h18M3 15h18M12 3v18';
  protected readonly icons: Record<HandleName, string> = {
    column: 'M5 12h.01M12 12h.01M19 12h.01',
    row: 'M12 5v.01M12 12v.01M12 19v.01',
    table: this.tableIcon,
    all: this.tableIcon,
  };

  protected readonly handles = signal<readonly Handle[]>([]);
  protected readonly open = signal<HandleName | null>(null);
  protected readonly items = computed(() => {
    const [service, open] = [this.service(), this.open()];
    const state = service?.state();
    if (!service || !state || !open) return [];
    return ITEMS.filter(
      ({ part, isActive }) =>
        open === 'all' || part === open || (open === 'row' && isActive === hasHeaderRow),
    ).map((item) => ({
      ...item,
      text: textOf(item, state),
      applies: service.can(item.command),
      checked: item.isActive?.(state),
    }));
  });

  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly menu = viewChild<ElementRef<HTMLElement>>('menu');
  protected readonly popup = new Popup(this.host);

  /** The focus is in the text or in these tools. */
  private readonly focused = signal(false);
  /** The cell under the mouse. It goes before the one with the cursor. */
  private readonly hovered = signal<HTMLElement | null>(null);
  private openedByKey = false;

  constructor() {
    effect((onCleanup) => {
      const dom = this.service()?.view()?.dom;
      if (!dom) return;
      const stop = new AbortController();
      this.focused.set(dom.contains(document.activeElement));
      dom.addEventListener(
        'keydown',
        (event) => {
          this.hovered.set(null);
          const { key, shiftKey, defaultPrevented } = event;
          // In a table the text takes Tab for the next cell, except after Esc.
          if (key !== 'Tab' || shiftKey || defaultPrevented) return;
          this.place();
          this.app.tick();
          const [first] = this.buttons('.handle');
          if (!first) return;
          event.preventDefault();
          first.focus();
        },
        { signal: stop.signal },
      );
      onCleanup(() => {
        stop.abort();
        this.popup.close();
      });
    });

    effect((onCleanup) => {
      const service = this.service();
      const view = service?.view();
      const isShown = !service?.readOnly() && (this.focused() || this.hovered());
      const state = service?.state();
      if (!view || !state || !isShown || !(this.hovered() || cellAround(state.selection.$head))) {
        this.handles.set([]);
        return;
      }
      // Once for each picture, after the text is drawn.
      let frame = requestAnimationFrame(() => this.place());
      const later = () => {
        cancelAnimationFrame(frame);
        frame = requestAnimationFrame(() => this.place());
      };
      const stop = new AbortController();
      const { signal } = stop;
      window.addEventListener('scroll', later, { signal, capture: true });
      window.addEventListener('resize', later, { signal });
      window.visualViewport?.addEventListener('resize', later, { signal });
      onCleanup(() => {
        cancelAnimationFrame(frame);
        stop.abort();
      });
    });

    // The menu goes away with the focus in it, for example when the page scrolls.
    effect(() => {
      if (this.popup.place()) return;
      this.open.set(null);
      if (untracked(this.menu)?.nativeElement.contains(document.activeElement)) {
        untracked(this.service)?.focus();
      }
    });
  }

  private place(): void {
    const view = this.service()?.view();
    const cell = view && this.cell(view);
    this.handles.set(cell ? findPlaces(view, cell, matchMedia(COMPACT).matches) : []);
  }

  private cell(view: EditorView): HTMLElement | null {
    const hovered = untracked(this.hovered);
    if (hovered?.isConnected) return hovered;
    const { selection } = view.state;
    const $cell =
      selection instanceof CellSelection ? selection.$headCell : cellAround(selection.$head);
    return $cell && (view.nodeDOM($cell.pos) as HTMLElement | null);
  }

  private buttons(selector: string): HTMLElement[] {
    return [...this.host.querySelectorAll<HTMLElement>(selector)];
  }

  protected press(name: HandleName, event: MouseEvent): void {
    if (this.popup.place()) return this.popup.close();
    const service = this.service();
    const view = service?.view();
    const cell = view && this.cell(view);
    if (!service || !cell) return;
    if (name !== 'all') service.run(selectTablePart(name, view.posAtDOM(cell, 0) - 1));
    // A click with the mouse has a count, a key press has none.
    this.openedByKey = event.detail === 0;
    this.open.set(name);
    this.popup.open(event.currentTarget as HTMLElement, WIDTH);
    this.app.tick();
    this.menu()?.nativeElement.querySelector<HTMLElement>('button')?.focus();
  }

  /** Between the handles, and back to the text. */
  protected moveOn(event: KeyboardEvent): void {
    const { key, shiftKey, target } = event;
    if (event.ctrlKey || event.altKey || event.metaKey) return;
    if (key === 'ArrowDown') {
      event.preventDefault();
      (target as HTMLElement).click();
    } else if (key === 'Escape') {
      this.service()?.focus();
    } else if (key === 'Tab') {
      event.preventDefault();
      const all = this.buttons('.handle');
      const next = all[all.indexOf(target as HTMLElement) + (shiftKey ? -1 : 1)];
      if (next) next.focus();
      else this.service()?.focus();
    }
  }

  protected moveInMenu(event: KeyboardEvent): void {
    const { key, target } = event;
    if (key === 'Escape' || key === 'Tab') {
      event.preventDefault();
      event.stopPropagation();
      if (this.openedByKey) this.buttons('.handle[aria-expanded="true"]')[0]?.focus();
      this.popup.close();
      return;
    }
    const all = this.buttons('[role="menu"] > button');
    const at = all.indexOf(target as HTMLElement);
    const next = {
      ArrowDown: (at + 1) % all.length,
      ArrowUp: (at - 1 + all.length) % all.length,
      Home: 0,
      End: all.length - 1,
    }[key];
    if (next === undefined) return;
    event.preventDefault();
    all[next].focus();
  }

  protected focusItem({ currentTarget }: Event): void {
    if (document.activeElement !== currentTarget) {
      (currentTarget as HTMLElement).focus({ preventScroll: true });
    }
  }

  protected choose({ command, applies }: { command: Command; applies: boolean }): void {
    if (!applies) return;
    const service = this.service();
    this.hovered.set(null);
    service?.run(command);
    service?.focus();
    this.popup.close();
  }

  protected focusMoved({ target }: Event): void {
    const dom = this.service()?.view()?.dom;
    const isInside = this.host.contains(target as Node);
    this.focused.set(isInside || !!dom?.contains(target as Node));
    if (!isInside) this.popup.close();
  }

  protected pointerMoved({ target, clientX, clientY, pointerType, buttons }: PointerEvent): void {
    if (pointerType !== 'mouse' || buttons || this.popup.place()) return;
    const dom = this.service()?.view()?.dom;
    if (!(target instanceof Element) || this.host.contains(target)) return;
    const cell = dom?.contains(target) ? target.closest<HTMLElement>('td, th') : null;
    if (cell) return this.hovered.set(cell);
    const last = this.hovered()?.closest('table')?.getBoundingClientRect();
    const isNear =
      last &&
      clientX > last.left - REACH &&
      clientX < last.right &&
      clientY > last.top - REACH &&
      clientY < last.bottom;
    if (!isNear) this.hovered.set(null);
  }
}

/** Says how many go when several are selected. */
function textOf({ label, several, part }: Item, state: EditorState): string {
  if (!several || !cellAround(state.selection.$head)) return label;
  const { top, bottom, left, right } = selectedRect(state);
  const count = part === 'row' ? bottom - top : right - left;
  return count > 1 ? `Delete ${count} ${several}` : label;
}

/**
 * Beside the table, and in sight while a part of a long table is. Above it if there is
 * room, otherwise below it or at the edge of what is in sight, but never over the cell.
 */
function findPlaces(view: EditorView, cell: HTMLElement, compact: boolean): Handle[] {
  const area = visibleArea(view.dom);
  const box = cell.getBoundingClientRect();
  const table = cell.closest('table')!.getBoundingClientRect();
  const size = compact ? 44 : 24;
  if (table.bottom < area.top + size || table.top > area.bottom - size) return [];

  const sides = (overlap: number) => [
    table.top + overlap - size,
    table.bottom - overlap,
    area.top + GAP,
    area.bottom - GAP - size,
  ];
  const isFree = (top: number) =>
    top >= area.top &&
    top + size <= area.bottom &&
    (top + size <= box.top + OVERLAP || top >= box.bottom - OVERLAP);
  const found = sides(compact ? -GAP : OVERLAP).findIndex(isFree);
  const side = found < 0 ? 2 : found;
  const top = Math.max(area.top, Math.min(sides(-GAP)[side], area.bottom - size));
  const within = (left: number) =>
    Math.max(area.left + GAP, Math.min(left, area.right - GAP - size));
  if (compact) return [{ name: 'all', top, left: within(table.right - size) }];

  const left = within(table.left - GAP - size);
  const middle = within(box.left + (box.width - size) / 2);
  const handles: Handle[] = [{ name: 'column', top: sides(OVERLAP)[side], left: middle }];
  if (box.bottom > area.top + size && box.top < area.bottom - size) {
    const center = box.top + (box.height - size) / 2;
    const rowTop = Math.max(area.top + GAP, Math.min(center, area.bottom - GAP - size));
    handles.push({ name: 'row', top: rowTop, left });
  }
  handles.push({ name: 'table', top, left });
  return handles;
}
