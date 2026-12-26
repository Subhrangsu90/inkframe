import { Component, computed, input } from '@angular/core';
import { Icon } from './icon';

const looks = {
  /** The one main action on a screen. */
  main: 'border-accent bg-accent text-on-accent hover:border-accent-hover hover:bg-accent-hover',
  plain: 'border-control bg-page text-text hover:bg-hover',
  /** Deleting for good. Its label names what it deletes. */
  danger: 'border-danger bg-danger text-on-danger hover:underline',
};

/** The design system's Button. While `busy`, it shows a spinner and ignores clicks. */
@Component({
  selector: 'button[appButton]',
  imports: [Icon],
  template: `
    @if (busy()) {
      <app-icon name="loader" class="animate-spin" />
    }
    <ng-content />
  `,
  host: {
    '[class]': 'classes()',
    '[attr.aria-busy]': 'busy() || null',
    // Not `disabled`, which would take the keyboard focus away.
    '[attr.aria-disabled]': 'busy() || null',
    '(click)': 'clicked($event)',
  },
})
export class Button {
  readonly look = input<keyof typeof looks>('plain');
  readonly busy = input(false);
  protected readonly classes = computed(
    () =>
      'ui-strong inline-flex h-(--nib-size-control) cursor-pointer items-center justify-center gap-1 ' +
      'rounded-control border px-3 whitespace-nowrap transition-colors duration-120 ' +
      `max-md:h-(--nib-size-touch) pointer-coarse:h-(--nib-size-touch) ${looks[this.look()]}`,
  );

  // Returns nothing: Angular cancels a click whose handler returns false.
  protected clicked(event: Event): void {
    if (this.busy()) event.preventDefault();
  }
}
