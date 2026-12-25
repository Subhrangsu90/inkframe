import { Component, computed, ElementRef, inject, input, signal } from '@angular/core';
import {
  TOOLBAR_GROUPS,
  type EditorService,
  type ToolbarButton,
  type ToolbarGroup,
} from '@nib0-ui/editor/core';
import { ToolbarDropdown } from './dropdown';
import { ToolbarNumberField } from './number-field';
import { ariaShortcut, shortcutText } from './shortcut';

/**
 * The formatting bar. It shows the buttons and lists of the editor's extensions,
 * and is empty while there is no editor. Pressing a button keeps the selection.
 */
@Component({
  selector: 'nib-toolbar',
  imports: [ToolbarDropdown, ToolbarNumberField],
  template: `
    @for (group of sections(); track group[0].name; let first = $first) {
      @if (!first) {
        <span class="line" role="separator" aria-orientation="vertical"></span>
      }
      @for (item of group; track item.name) {
        @if (item.select; as select) {
          <nib-toolbar-dropdown
            [select]="select"
            [service]="service()"
            [tabStop]="item.name === tabStop()"
            (focusin)="focused.set(item.name)"
          />
        } @else if (item.number; as number) {
          <nib-toolbar-number
            [number]="number"
            [service]="service()"
            [tabStop]="item.name === tabStop()"
            (focusin)="focused.set(item.name)"
          />
        } @else if (item.button; as button) {
          <button
            type="button"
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
  `,
  styles: `
    :host {
      display: flex;
      flex-shrink: 0;
      align-items: center;
      gap: 2px;
      height: var(--nib-size-toolbar);
      padding: 0 var(--nib-space-3);
      border-bottom: 1px solid var(--nib-line);
      background: var(--nib-panel);
      /* One row that scrolls, never a second row. */
      overflow-x: auto;
      scrollbar-width: none;
    }
    button {
      display: inline-flex;
      flex: none;
      align-items: center;
      justify-content: center;
      width: var(--nib-size-control);
      height: var(--nib-size-control);
      padding: 0;
      border: 0;
      border-radius: var(--nib-radius-control);
      background: transparent;
      color: var(--nib-text);
      cursor: pointer;
    }
    button:hover {
      background: var(--nib-hover);
    }
    button[aria-pressed='true'] {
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
      width: 18px;
      height: 18px;
      fill: none;
      stroke: currentColor;
      stroke-width: 1.75;
      stroke-linecap: round;
      stroke-linejoin: round;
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
      button {
        width: var(--nib-size-touch);
        height: var(--nib-size-touch);
      }
    }
  `,
  host: {
    role: 'toolbar',
    // Firefox makes a row that scrolls a Tab stop of its own. The buttons are enough.
    tabindex: '-1',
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

  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef);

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
    return this.groups()
      .map((group) => items.filter((item) => item.group === group))
      .filter((group) => group.length);
  });

  /** Tab stops once in the bar: at the button that had the focus last. */
  protected readonly focused = signal('');
  protected readonly tabStop = computed(() => {
    const names = this.sections().flatMap((group) => group.map((item) => item.name));
    return names.includes(this.focused()) ? this.focused() : names[0];
  });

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
    const buttons = [...this.host.nativeElement.querySelectorAll<HTMLElement>('button, input')];
    const at = buttons.findIndex((button) => button === event.target);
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
