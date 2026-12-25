import { Component, computed, input } from '@angular/core';
import type { FieldTree } from '@angular/forms/signals';
import { Icon } from '../../shared/ui/icon';

/** An error about the whole form, not about one field. */
@Component({
  selector: 'if-form-error',
  imports: [Icon],
  template: `
    @if (message(); as text) {
      <p class="flex gap-2 rounded-surface bg-danger-soft p-3 text-danger" role="alert">
        <if-icon name="alert" />{{ text }}
      </p>
    }
  `,
  host: { class: 'empty:hidden' },
})
export class FormError {
  readonly form = input.required<FieldTree<unknown>>();
  protected readonly message = computed(() => this.form()().errors()[0]?.message);
}
