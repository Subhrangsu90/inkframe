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
import { shortcutText } from './shortcut';

/** Between the list and the edges of the window. */
const GAP = 8;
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
      [title]="select().label"
      [attr.aria-label]="select().label"
      [attr.aria-expanded]="place() !== null"
      [attr.aria-controls]="place() ? id : null"
      [attr.aria-activedescendant]="place() ? id + '-' + at() : null"
      [attr.aria-disabled]="applies() ? null : true"
      (mousedown)="$event.preventDefault()"
      (click)="press($event)"
      (keydown.arrowDown)="open($event)"
      (keydown.arrowUp)="open($event)"
    >
      <span>{{ active()?.label ?? select().label }}</span>
      <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
    </button>
    @if (place(); as place) {
      <div
        class="list"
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
            [attr.aria-selected]="option === active()"
            (pointermove)="at.set(index)"
            (click)="choose(option, $event.detail > 0)"
          >
            {{ option.label }}
            @if (option.shortcut) {
              <kbd aria-hidden="true">{{ keys(option.shortcut) }}</kbd>
            }
          </div>
        }
      </div>
    }
  `,
  styles: `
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
    /* Fixed, because the toolbar cuts off what is outside it. */
    .list {
      position: fixed;
      z-index: var(--nib-layer-menu);
      box-sizing: border-box;
      width: 240px;
      padding: var(--nib-space-1);
      overflow-y: auto;
      border: 1px solid var(--nib-line);
      border-radius: var(--nib-radius-surface);
      background: var(--nib-page);
      box-shadow: var(--nib-shadow-menu);
      color: var(--nib-text);
      font: var(--text-ui-body);
    }
    [role='option'] {
      display: flex;
      box-sizing: border-box;
      align-items: center;
      min-height: 32px;
      padding: 6px var(--nib-space-2);
      border-radius: var(--nib-radius-control);
      cursor: pointer;
    }
    .at {
      background: var(--nib-hover);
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
      [role='option'] {
        min-height: var(--nib-size-touch);
      }
      kbd {
        display: none;
      }
    }
  `,
})
export class ToolbarDropdown {
  readonly select = input.required<ToolbarSelect>();
  readonly service = input<EditorService | null | undefined>();
  /** Whether Tab stops here. The toolbar is one Tab stop. */
  readonly tabStop = input(false);

  protected readonly id = `nib-toolbar-list-${++lists}`;
  /** Where the open list is, or null while it is closed. */
  protected readonly place = signal<{ top: number; left: number; height: number } | null>(null);
  /** The option that Enter chooses. */
  protected readonly at = signal(0);

  protected readonly active = computed(() => {
    const state = this.service()?.state();
    return state ? this.select().options.find((option) => option.isActive(state)) : undefined;
  });
  protected readonly applies = computed(() =>
    this.select().options.some((option) => this.service()?.can(option.command)),
  );

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly trigger = viewChild.required<ElementRef<HTMLElement>>('trigger');
  private opened?: AbortController;

  constructor() {
    inject(DestroyRef).onDestroy(() => this.opened?.abort());
  }

  protected keys(shortcut: string): string {
    return shortcutText(shortcut);
  }

  protected press(event: MouseEvent): void {
    if (!this.place()) this.open();
    // Enter and Space on the button also arrive as a click, but without a count.
    else if (event.detail === 0) this.choose(this.select().options[this.at()], false);
    else this.close();
  }

  protected open(event?: Event): void {
    event?.preventDefault();
    if (this.place() || !this.applies()) return;
    const { options } = this.select();
    this.at.set(Math.max(0, options.indexOf(this.active()!)));
    const { left, bottom } = this.trigger().nativeElement.getBoundingClientRect();
    const top = bottom + GAP / 2;
    this.place.set({
      top,
      left: Math.max(GAP, Math.min(left, innerWidth - 240 - GAP)),
      height: Math.max(120, innerHeight - top - GAP),
    });

    this.opened = new AbortController();
    const { signal } = this.opened;
    const outside = ({ target }: Event) => {
      if (!this.host.contains(target as Node)) this.close();
    };
    // On the way down, before the editor sees them.
    document.addEventListener('keydown', (key) => this.move(key), { signal, capture: true });
    document.addEventListener('pointerdown', outside, { signal, capture: true });
    window.addEventListener('scroll', outside, { signal, capture: true });
    window.addEventListener('resize', () => this.close(), { signal });
  }

  /** With the mouse the focus goes back to the text. With the keyboard it stays here. */
  protected choose(option: ToolbarOption, byMouse: boolean): void {
    this.close();
    const service = this.service();
    service?.run(option.command);
    if (byMouse) service?.focus();
  }

  private close(): void {
    this.opened?.abort();
    this.place.set(null);
  }

  private move(event: KeyboardEvent): void {
    const { options } = this.select();
    const onButton = event.target === this.trigger().nativeElement;
    if (['Shift', 'Control', 'Alt', 'Meta'].includes(event.key)) return;
    if (onButton && (event.key === 'Enter' || event.key === ' ')) return;

    const next = {
      ArrowDown: Math.min(this.at() + 1, options.length - 1),
      ArrowUp: Math.max(this.at() - 1, 0),
      Home: 0,
      End: options.length - 1,
    }[event.key];
    if (next !== undefined) {
      this.at.set(next);
      document.getElementById(`${this.id}-${next}`)?.scrollIntoView?.({ block: 'nearest' });
    } else if (event.key === 'Enter') {
      this.choose(options[this.at()], false);
    } else {
      this.close();
      // Any other key does what it always does, such as typing.
      if (event.key !== 'Escape') return;
    }
    event.preventDefault();
    event.stopPropagation();
  }
}
