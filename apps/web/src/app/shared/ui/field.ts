import {
  Component,
  computed,
  ElementRef,
  input,
  model,
  output,
  signal,
  viewChild,
} from '@angular/core';
import type { FormValueControl, ValidationError } from '@angular/forms/signals';
import { Icon } from './icon';

let count = 0;

/**
 * The design system's Field: a label, a text field, and help or an error. Use it with
 * `[formField]`. A link placed inside it stands at the end of the label's row.
 */
@Component({
  selector: 'app-field',
  imports: [Icon],
  template: `
    <div class="flex justify-between gap-2">
      <label class="ui-strong" [for]="id">{{ label() }}</label>
      <ng-content />
    </div>
    <div class="relative">
      <input
        #control
        class="block h-10 w-full rounded-control border border-control bg-page px-3 aria-invalid:border-2 aria-invalid:border-danger max-md:h-(--nib-size-touch) max-md:text-base pointer-coarse:h-(--nib-size-touch) pointer-coarse:text-base"
        [class.pr-11]="type() === 'password'"
        [id]="id"
        [type]="passwordShown() ? 'text' : type()"
        [attr.autocomplete]="autocomplete()"
        [attr.aria-required]="required() || null"
        [attr.aria-invalid]="error() ? true : null"
        [attr.aria-describedby]="error() || help() ? id + '-note' : null"
        [value]="value()"
        (input)="value.set(control.value)"
        (blur)="left()"
      />
      @if (type() === 'password') {
        <button
          type="button"
          class="absolute inset-y-1 right-1 flex w-9 cursor-pointer items-center justify-center rounded-control hover:bg-hover aria-pressed:bg-accent-soft aria-pressed:text-accent-text"
          aria-label="Show password"
          title="Show password"
          [attr.aria-pressed]="passwordShown()"
          (click)="passwordShown.set(!passwordShown())"
        >
          <app-icon name="eye" />
        </button>
      }
    </div>
    @if (error(); as text) {
      <p class="ui-small flex gap-1 text-danger" role="alert" [id]="id + '-note'">
        <app-icon name="alert" />{{ text }}
      </p>
    } @else if (help()) {
      <p class="ui-small text-muted" [id]="id + '-note'">{{ help() }}</p>
    }
  `,
  host: { class: 'grid min-w-0 gap-1' },
})
export class Field implements FormValueControl<string> {
  readonly label = input.required<string>();
  readonly type = input<'text' | 'email' | 'password'>('text');
  /** Tells password managers what belongs here. */
  readonly autocomplete = input.required<string>();
  readonly help = input('');

  // Set by [formField].
  readonly value = model('');
  readonly touched = input(false);
  readonly required = input(false);
  readonly errors = input<readonly ValidationError.WithOptionalFieldTree[]>([]);
  readonly touch = output<void>();

  protected readonly id = `app-field-${++count}`;
  protected readonly passwordShown = signal(false);
  protected readonly error = computed(() => (this.touched() && this.errors()[0]?.message) || '');
  private readonly control = viewChild.required<ElementRef<HTMLInputElement>>('control');

  focus(options?: FocusOptions): void {
    this.control().nativeElement.focus(options);
  }

  /** A field that was only passed through isn't wrong yet. Submitting checks it. */
  protected left(): void {
    if (this.value()) this.touch.emit();
  }
}
