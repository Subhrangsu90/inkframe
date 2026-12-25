import {
  Component,
  computed,
  DestroyRef,
  ElementRef,
  inject,
  input,
  signal,
  viewChild,
} from '@angular/core';
import type { EditorService, ToolbarOption, ToolbarSelect } from '@nib0-ui/editor/core';
import { MENU_STYLES } from './menu-styles';
import { Popup } from './popup';
import { ariaShortcut, shortcutText } from './shortcut';

let lists = 0;

/**
 * A list of choices in the toolbar. Opened with the mouse or a finger, the focus
 * stays in the text, so a phone keeps its keyboard. Keys work in both cases.
 */
@Component({
  selector: 'nib-toolbar-dropdown',
  template: `
    <button
      #trigger
      type="button"
      role="combobox"
      aria-haspopup="listbox"
      [tabIndex]="tabStop() ? 0 : -1"
      [title]="title()"
      [class.icon]="select().icon"
      [attr.aria-label]="select().label"
      [attr.aria-keyshortcuts]="ariaKeys()"
      [attr.aria-expanded]="popup.place() !== null"
      [attr.aria-controls]="popup.place() ? id : null"
      [attr.aria-activedescendant]="popup.place() ? id + '-' + at() : null"
      [attr.aria-disabled]="applies() ? null : true"
      (mousedown)="$event.preventDefault()"
      (click)="press($event)"
      (keydown.arrowDown)="open($event)"
      (keydown.arrowUp)="open($event)"
    >
      @if (select().icon; as icon) {
        <svg viewBox="0 0 24 24" aria-hidden="true"><path [attr.d]="icon" /></svg>
        <span class="hidden">{{ active()?.label }}</span>
      } @else {
        <span>{{ active()?.label ?? select().label }}</span>
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
      }
    </button>
    @if (popup.place(); as place) {
      <div
        class="list"
        [class.swatches]="select().columns"
        [style.--columns]="select().columns"
        role="listbox"
        [id]="id"
        [attr.aria-label]="select().label"
        [style.top.px]="place.top"
        [style.left.px]="place.left"
        [style.max-height.px]="place.height"
        (mousedown)="$event.preventDefault()"
      >
        @for (option of select().options; track option.name; let index = $index) {
          <!-- The keys are handled for the whole document while the list is open. -->
          <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -->
          <div
            role="option"
            [id]="id + '-' + index"
            [class.at]="index === at()"
            [class.swatch]="option.swatch"
            [style.font-family]="option.font"
            [attr.title]="option.swatch ? option.label : null"
            [attr.aria-label]="option.swatch ? option.label : null"
            [attr.aria-selected]="option === active()"
            (pointermove)="at.set(index)"
            (click)="choose(option, $event.detail > 0)"
          >
            @if (option.swatch) {
              <i [style.background]="option.swatch"></i>
            } @else {
              {{ option.label }}
            }
            @if (option.shortcut) {
              <kbd aria-hidden="true">{{ keys(option.shortcut) }}</kbd>
            }
          </div>
        }
        @if (select().columns) {
          <!-- A color never stands without its name. -->
          <p aria-hidden="true">{{ select().options[at()].label }}</p>
        }
      </div>
    }
  `,
  styles: [
    MENU_STYLES,
    `
      :host {
        display: flex;
        flex: none;
      }
      button {
        display: inline-flex;
        align-items: center;
        justify-content: space-between;
        gap: var(--nib-space-1);
        width: 108px;
        height: var(--nib-size-control);
        padding: 0 var(--nib-space-2);
        border: 0;
        border-radius: var(--nib-radius-control);
        background: transparent;
        color: var(--nib-text);
        font: var(--text-ui-body);
        white-space: nowrap;
        cursor: pointer;
      }
      button > span {
        overflow: hidden;
        text-overflow: ellipsis;
      }
      .icon {
        justify-content: center;
        width: var(--nib-size-control);
        padding: 0;
      }
      .icon svg {
        width: 18px;
        height: 18px;
      }
      .hidden {
        position: absolute;
        width: 1px;
        height: 1px;
        clip-path: inset(50%);
      }
      button:hover {
        background: var(--nib-hover);
      }
      button[aria-expanded='true'] {
        background: var(--nib-accent-soft);
        color: var(--nib-accent-text);
      }
      button[aria-disabled] {
        opacity: 0.4;
        cursor: not-allowed;
      }
      /* Inside the button, because a scrolling row cuts off what is outside. */
      button:focus-visible {
        outline: 2px solid var(--nib-accent-text);
        outline-offset: -2px;
      }
      svg {
        flex: none;
        width: 14px;
        height: 14px;
        fill: none;
        stroke: currentColor;
        stroke-width: 1.75;
        stroke-linecap: round;
        stroke-linejoin: round;
      }
      .list {
        width: 240px;
      }
      .swatches {
        --cell: 40px;
        display: grid;
        grid-template-columns: repeat(var(--columns), var(--cell));
        width: auto;
      }
      .swatches > :not(.swatch) {
        grid-column: 1 / -1;
      }
      .swatch {
        justify-content: center;
        width: var(--cell);
        height: var(--cell);
        padding: 0;
      }
      i {
        box-sizing: border-box;
        width: 28px;
        height: 28px;
        border: 1px solid var(--nib-control);
        border-radius: var(--nib-radius-control);
      }
      [aria-selected='true'] > i {
        outline: 2px solid var(--nib-accent-text);
        outline-offset: 2px;
      }
      p {
        margin: 0;
        padding: var(--nib-space-1) var(--nib-space-2);
        color: var(--nib-muted);
        font: var(--text-ui-caption);
      }
      [aria-selected='true'] {
        color: var(--nib-accent-text);
        font-weight: 600;
      }
      kbd {
        margin-left: auto;
        color: var(--nib-muted);
        font: var(--text-ui-small);
      }
      @media (pointer: coarse), (width < 768px) {
        button {
          height: var(--nib-size-touch);
        }
        .icon {
          width: var(--nib-size-touch);
        }
        .swatches {
          --cell: var(--nib-size-touch);
        }
        kbd {
          display: none;
        }
      }
    `,
  ],
})
export class ToolbarDropdown {
  readonly select = input.required<ToolbarSelect>();
  readonly service = input<EditorService | null | undefined>();
  /** Whether Tab stops here. The toolbar is one Tab stop. */
  readonly tabStop = input(false);

  protected readonly id = `nib-toolbar-list-${++lists}`;
  /** The option that Enter chooses. */
  protected readonly at = signal(0);

  protected readonly active = computed(() => {
    const state = this.service()?.state();
    return state ? this.select().options.find((option) => option.isActive(state)) : undefined;
  });
  protected readonly applies = computed(() =>
    this.select().options.some((option) => this.service()?.can(option.command)),
  );

  protected readonly title = computed(() => {
    const { label, shortcut } = this.select();
    return shortcut ? `${label} (${shortcutText(shortcut)})` : label;
  });
  protected readonly ariaKeys = computed(() => {
    const { shortcut } = this.select();
    return shortcut ? ariaShortcut(shortcut) : null;
  });

  protected readonly popup = new Popup(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement as HTMLElement,
  );
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');

  constructor() {
    inject(DestroyRef).onDestroy(() => this.popup.close());
  }

  protected keys(shortcut: string): string {
    return shortcutText(shortcut);
  }

  protected press(event: MouseEvent): void {
    if (!this.popup.place()) this.open();
    // Enter and Space on the button also arrive as a click, but without a count.
    else if (event.detail === 0) this.choose(this.select().options[this.at()], false);
    else this.popup.close();
  }

  protected open(event?: Event): void {
    event?.preventDefault();
    if (this.popup.place() || !this.applies()) return;
    const { options } = this.select();
    this.at.set(Math.max(0, options.indexOf(this.active()!)));
    // On the way down, before the editor sees the keys.
    this.popup.open(this.trigger().nativeElement, 240, (event) => this.move(event));
  }

  /** With the mouse the focus goes back to the text. With the keyboard it stays here. */
  protected choose(option: ToolbarOption, byMouse: boolean): void {
    this.popup.close();
    const service = this.service();
    service?.run(option.command);
    if (byMouse) service?.focus();
  }

  /** Where the arrow keys lead. Swatches are in rows, below one full row. */
  private neighbours(): Partial<Record<string, number>> {
    const last = this.select().options.length - 1;
    const { columns } = this.select();
    const at = this.at();
    const step = (by: number) => Math.max(0, Math.min(at + by, last));
    if (!columns) return { ArrowDown: step(1), ArrowUp: step(-1) };
    return {
      ArrowRight: step(1),
      ArrowLeft: step(-1),
      ArrowDown: at === 0 ? 1 : at + columns > last ? at : at + columns,
      ArrowUp: at <= columns ? 0 : at - columns,
    };
  }

  private move(event: KeyboardEvent): void {
    const { options } = this.select();
    const onButton = event.target === this.trigger().nativeElement;
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    if (onButton && (event.key === 'Enter' || event.key === ' ')) return;

    const next = {
      ...this.neighbours(),
      Home: 0,
      End: options.length - 1,
    }[event.key];
    if (next !== undefined) {
      this.at.set(next);
      document.getElementById(`${this.id}-${next}`)?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      this.choose(options[this.at()], false);
    } else {
      this.popup.close();
      // Any other key does what it always does, such as typing.
      if (event.key !== 'Escape') return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
}
