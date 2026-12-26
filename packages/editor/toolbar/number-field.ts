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
import type { EditorService, ToolbarNumber } from '@nib0-ui/editor/core';
import { showSelection } from './kept-selection';
import { MENU_STYLES } from './menu-styles';
import { Popup } from './popup';

let fields = 0;

/**
 * A number in the toolbar: typed, or chosen from a list. Enter uses it. Leaving the
 * field or pressing Esc changes nothing.
 */
@Component({
  selector: 'nib-toolbar-number',
  template: `
    <input
      #field
      type="text"
      inputmode="decimal"
      autocomplete="off"
      role="combobox"
      aria-haspopup="listbox"
      aria-autocomplete="none"
      [tabIndex]="tabStop() ? 0 : -1"
      [title]="number().label"
      [value]="shown()"
      [readOnly]="!applies()"
      [attr.aria-label]="number().label"
      [attr.aria-expanded]="popup.place() !== null"
      [attr.aria-controls]="popup.place() ? id : null"
      [attr.aria-activedescendant]="popup.place() && at() >= 0 ? id + '-' + at() : null"
      [attr.aria-disabled]="applies() ? null : true"
      (pointerdown)="byMouse = true"
      (mouseup)="released($event)"
      (click)="open()"
      (focus)="entered()"
      (blur)="left()"
      (input)="at.set(-1)"
      (keydown)="press($event)"
    />
    @if (popup.place(); as place) {
      <div
        class="list"
        role="listbox"
        [id]="id"
        [attr.aria-label]="number().label"
        [style.top.px]="place.top"
        [style.left.px]="place.left"
        [style.max-height.px]="place.height"
        (mousedown)="$event.preventDefault()"
      >
        @for (choice of number().choices; track choice; let index = $index) {
          <!-- The keys are handled in the field, which keeps the focus. -->
          <!-- eslint-disable-next-line @angular-eslint/template/click-events-have-key-events, @angular-eslint/template/interactive-supports-focus -->
          <div
            role="option"
            [id]="id + '-' + index"
            [class.at]="index === at()"
            [attr.aria-selected]="choice === current()"
            (pointermove)="at.set(index)"
            (click)="use(choice)"
          >
            {{ choice }}
          </div>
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
      input {
        box-sizing: border-box;
        width: 44px;
        height: 28px;
        padding: 0;
        border: 1px solid var(--nib-control);
        border-radius: var(--nib-radius-control);
        background: var(--nib-page);
        color: var(--nib-text);
        font: var(--text-ui-body);
        text-align: center;
      }
      input[aria-disabled] {
        opacity: 0.4;
        cursor: not-allowed;
      }
      /* Inside the field, because a scrolling row cuts off what is outside. */
      input:focus-visible {
        outline: 2px solid var(--nib-accent-text);
        outline-offset: -2px;
      }
      .list {
        width: 72px;
      }
      [role='option'] {
        justify-content: center;
      }
      [aria-selected='true'] {
        color: var(--nib-accent-text);
        font-weight: 600;
      }
      @media (pointer: coarse), (width < 768px) {
        input {
          width: 52px;
          height: var(--nib-size-touch);
          font: var(--text-ui-input);
        }
      }
    `,
  ],
})
export class ToolbarNumberField {
  readonly number = input.required<ToolbarNumber>();
  readonly service = input<EditorService | null | undefined>();
  /** Whether Tab stops here. The toolbar is one Tab stop. */
  readonly tabStop = input(false);

  protected readonly id = `nib-toolbar-number-${++fields}`;
  protected readonly popup = new Popup(
    inject<ElementRef<HTMLElement>>(ElementRef).nativeElement as HTMLElement,
  );
  /** The choice that Enter uses, or -1 for what is typed. */
  protected readonly at = signal(-1);
  /** Then the focus goes back to the text afterwards. With the keyboard it stays here. */
  protected byMouse = false;

  protected readonly current = computed(() => {
    const state = this.service()?.state();
    return state ? this.number().value(state) : undefined;
  });
  /** Empty when the selected text has several. */
  protected readonly shown = computed(() => String(this.current() ?? ''));
  protected readonly applies = computed(
    () => this.service()?.can(this.number().setValue(this.number().choices[0])) ?? false,
  );

  private readonly field = viewChild.required<ElementRef<HTMLInputElement>>('field');
  private hideSelection?: () => void;

  constructor() {
    inject(DestroyRef).onDestroy(() => {
      this.popup.close();
      this.hideSelection?.();
    });
  }

  /** Safari would put the cursor there now, and drop what `entered` selected. */
  protected released(event: MouseEvent): void {
    if (!this.popup.place()) event.preventDefault();
  }

  protected open(): void {
    if (this.popup.place() || !this.applies()) return;
    this.at.set(this.number().choices.indexOf(this.current() ?? NaN));
    this.popup.open(this.field().nativeElement, 72);
  }

  protected entered(): void {
    this.field().nativeElement.select();
    const view = this.service()?.view();
    if (view) this.hideSelection = showSelection(view);
  }

  protected left(): void {
    this.byMouse = false;
    this.hideSelection?.();
    this.popup.close();
    this.reset();
  }

  protected use(value: number): void {
    const { byMouse } = this;
    const service = this.service();
    this.popup.close();
    service?.run(this.number().setValue(value));
    this.reset();
    if (byMouse) service?.focus();
    else this.field().nativeElement.select();
  }

  protected press(event: KeyboardEvent): void {
    const { choices } = this.number();
    const { value } = this.field().nativeElement;
    switch (event.key) {
      case 'ArrowDown':
      case 'ArrowUp':
        if (!this.popup.place()) this.open();
        else this.moveTo(this.at() + (event.key === 'ArrowDown' ? 1 : -1));
        break;
      case 'Enter': {
        const typed = Number.parseFloat(value.replace(',', '.'));
        if (this.popup.place() && this.at() >= 0) this.use(choices[this.at()]);
        else if (value !== this.shown() && Number.isFinite(typed)) this.use(typed);
        else this.reset();
        break;
      }
      case 'Escape':
        this.reset();
        if (this.popup.place()) this.popup.close();
        else this.service()?.focus();
        break;
      default:
        // While a number is typed, the arrow keys move in it and not along the toolbar.
        if (value !== this.shown()) event.stopPropagation();
        return;
    }
    event.preventDefault();
    event.stopPropagation();
  }

  private moveTo(index: number): void {
    const next = Math.max(0, Math.min(index, this.number().choices.length - 1));
    this.at.set(next);
    document.getElementById(`${this.id}-${next}`)?.scrollIntoView?.({ block: 'nearest' });
  }

  private reset(): void {
    this.field().nativeElement.value = this.shown();
  }
}
