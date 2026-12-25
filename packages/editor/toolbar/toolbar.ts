import { NgTemplateOutlet } from '@angular/common';
import {
  afterRenderEffect,
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import {
  TOOLBAR_GROUPS,
  type EditorService,
  type ToolbarButton,
  type ToolbarGroup,
} from '@nib0-ui/editor/core';
import { BUTTON_STYLES } from './button-styles';
import { ToolbarDropdown } from './dropdown';
import { MoreTools } from './more-tools';
import { ToolbarNumberField } from './number-field';
import { ariaShortcut, shortcutText } from './shortcut';

/** The room that the "More tools" button needs, at its larger size. */
const MORE_WIDTH = 46;
const MORE = 'more-tools';

/**
 * The formatting bar. It shows the buttons and lists of the editor's extensions,
 * and is empty while there is no editor. Pressing a button keeps the selection. What
 * doesn't fit goes into "More tools", from the right. On a phone the bar scrolls.
 */
@Component({
  selector: 'nib-toolbar',
  imports: [MoreTools, NgTemplateOutlet, ToolbarDropdown, ToolbarNumberField],
  template: `
    <ng-template #tools let-groups let-isRow="isRow">
      @for (group of groups; track group[0].name; let first = $first) {
        @if (!first) {
          <span
            class="line"
            role="separator"
            [class.out]="isRow && group[0].index >= fit()"
            aria-orientation="vertical"
          ></span>
        }
        @for (item of group; track item.name) {
          @if (item.select; as select) {
            <nib-toolbar-dropdown
              [select]="select"
              [service]="service()"
              [class.out]="isRow && item.index >= fit()"
              [tabStop]="item.name === tabStop()"
              (focusin)="focused.set(item.name)"
            />
          } @else if (item.number; as number) {
            <nib-toolbar-number
              [number]="number"
              [service]="service()"
              [class.out]="isRow && item.index >= fit()"
              [tabStop]="item.name === tabStop()"
              (focusin)="focused.set(item.name)"
            />
          } @else if (item.button; as button) {
            <button
              type="button"
              [class.out]="isRow && item.index >= fit()"
              [tabIndex]="item.name === tabStop() ? 0 : -1"
              [title]="button.title"
              [attr.aria-label]="button.label"
              [attr.aria-keyshortcuts]="button.keys"
              [attr.aria-pressed]="button.isActive ? isActive(button) : null"
              [attr.aria-disabled]="service()?.can(button.command) ? null : true"
              (focus)="focused.set(item.name)"
              (mousedown)="$event.preventDefault()"
              (click)="press(button, $event)"
            >
              <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="button.icon" /></svg>
            </button>
          }
        }
      }
    </ng-template>
    <!-- Firefox makes a row that scrolls a Tab stop of its own. The buttons are enough. -->
    <div #row class="row" tabindex="-1">
      <ng-container
        [ngTemplateOutlet]="tools"
        [ngTemplateOutletContext]="{ $implicit: sections(), isRow: true }"
      />
    </div>
    @if (rest().length) {
      <nib-toolbar-more
        [tools]="more"
        [service]="service()"
        [tabStop]="tabStop() === 'more-tools'"
        (focusin)="enter($event)"
      />
    }
    <ng-template #more>
      <ng-container
        [ngTemplateOutlet]="tools"
        [ngTemplateOutletContext]="{ $implicit: rest(), isRow: false }"
      />
    </ng-template>
  `,
  styles: [
    BUTTON_STYLES,
    `
      :host {
        display: flex;
        flex-shrink: 0;
        align-items: center;
        gap: 2px;
        box-sizing: border-box;
        height: var(--nib-size-toolbar);
        padding: 0 var(--nib-space-3);
        border-bottom: 1px solid var(--nib-line);
        background: var(--nib-panel);
      }
      .row {
        display: flex;
        flex: 1 1 auto;
        align-items: center;
        gap: 2px;
        min-width: 0;
        overflow: clip;
      }
      /* Still there, so that its width is known when the bar gets wider. */
      .out {
        visibility: hidden;
      }
      .line {
        flex: none;
        width: 1px;
        height: 20px;
        margin: 0 var(--nib-space-1);
        background: var(--nib-line);
      }
      @media (pointer: coarse), (width < 768px) {
        :host {
          padding: 0 var(--nib-space-1);
        }
      }
      /* One row that scrolls, never a second row. */
      @media (width < 768px) {
        .row {
          overflow-x: auto;
          scrollbar-width: none;
        }
      }
    `,
  ],
  host: {
    role: 'toolbar',
    '[attr.aria-label]': 'label()',
    '(keydown)': 'move($event)',
  },
})
export class Toolbar {
  /** The `service` of the `<nib-editor>` this bar belongs to. */
  readonly service = input<EditorService | null | undefined>();

  /** The name screen readers announce. */
  readonly label = input('Formatting');

  /** Which groups it shows, from left to right. */
  readonly groups = input<readonly ToolbarGroup[]>(TOOLBAR_GROUPS);

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly row = viewChild.required<ElementRef<HTMLElement>>('row');

  protected readonly sections = computed(() => {
    const items = (this.service()?.extensions() ?? [])
      .flatMap((extension) => extension.toolbar ?? [])
      .map((item) => ({
        name: item.name,
        group: item.group,
        select: 'options' in item ? item : null,
        number: 'choices' in item ? item : null,
        button: 'command' in item ? described(item) : null,
      }));
    let index = 0;
    return this.groups()
      .map((group) => items.filter((item) => item.group === group))
      .filter((group) => group.length)
      .map((group) => group.map((item) => ({ ...item, index: index++ })));
  });

  /** How many items fit in the bar. */
  protected readonly fit = signal(Infinity);
  /** The items that don't. */
  protected readonly rest = computed(() =>
    this.sections()
      .map((group) => group.filter((item) => item.index >= this.fit()))
      .filter((group) => group.length),
  );

  /** Tab stops once in the bar: at the button that had the focus last. */
  protected readonly focused = signal('');
  protected readonly tabStop = computed(() => {
    const items = this.sections().flat();
    if (this.focused() === MORE && this.rest().length) return MORE;
    const item = items.find(({ name }) => name === this.focused()) ?? items[0];
    return item && item.index >= this.fit() ? MORE : item?.name;
  });

  constructor() {
    const resized =
      typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(() => this.measure());
    afterRenderEffect({
      earlyRead: () => {
        this.sections();
        this.measure();
        resized?.observe(this.host);
      },
    });
    inject(DestroyRef).onDestroy(() => resized?.disconnect());
  }

  /** Finds out how many items fit. All of them are in the row, also those that don't show. */
  private measure(): void {
    const row = this.row().nativeElement;
    const { paddingLeft, paddingRight } = getComputedStyle(this.host);
    const width = this.host.clientWidth - parseFloat(paddingLeft) - parseFloat(paddingRight);
    const { left } = row.getBoundingClientRect();
    const ends = [...row.children]
      .filter((child) => !child.matches('.line'))
      .map((item) => item.getBoundingClientRect().right - left);
    // Half a pixel, because the browser rounds one and not the other.
    const isWhole = getComputedStyle(row).overflowX === 'auto' || !(ends.at(-1)! > width + 0.5);
    this.fit.set(isWhole ? Infinity : ends.filter((end) => end <= width - MORE_WIDTH).length);
  }

  protected enter({ target }: Event): void {
    if ((target as HTMLElement).matches('nib-toolbar-more > button')) this.focused.set(MORE);
  }

  protected isActive(button: ToolbarButton): boolean {
    const state = this.service()?.state();
    return !!state && !!button.isActive?.(state);
  }

  protected press(button: ToolbarButton, event: MouseEvent): void {
    const service = this.service();
    // A click has a count, a key press has none. With the keyboard the focus stays
    // here, so that several buttons can be pressed in a row.
    if (service?.run(button.command) && event.detail > 0) service.focus();
  }

  protected move(event: KeyboardEvent): void {
    if (event.ctrlKey || event.altKey || event.metaKey || event.shiftKey) return;
    const target = event.target as HTMLElement;
    // In "More tools" they stay among its tools.
    const panel = target.closest('.panel');
    const buttons = [...(panel ?? this.host).querySelectorAll<HTMLElement>('button, input')].filter(
      (button) => !button.closest('.out') && button.closest('.panel') === panel,
    );
    const at = buttons.findIndex((button) => button === target);
    const next = {
      ArrowRight: (at + 1) % buttons.length,
      ArrowLeft: (at - 1 + buttons.length) % buttons.length,
      Home: 0,
      End: buttons.length - 1,
    }[event.key];
    if (at < 0 || next === undefined) return;
    event.preventDefault();
    buttons[next].focus();
  }
}

const described = (button: ToolbarButton) => ({
  ...button,
  title: button.shortcut ? `${button.label} (${shortcutText(button.shortcut)})` : button.label,
  keys: button.shortcut ? ariaShortcut(button.shortcut) : null,
});
