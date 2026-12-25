import { Component, input } from '@angular/core';
import { Icon } from './icon';

/** A message that stays until the situation changes. One at a time, with one action. */
@Component({
  selector: 'app-banner',
  imports: [Icon],
  template: `
    <app-icon name="alert" [class]="look() === 'danger' ? 'text-danger' : 'text-warning'" />
    <p class="min-w-0 flex-1"><ng-content /></p>
    <ng-content select="button, a" />
  `,
  host: {
    class: 'banner flex items-center gap-2 px-3 py-2 md:rounded-surface',
    '[class]': "look() === 'danger' ? 'bg-danger-soft' : 'bg-warning-soft'",
  },
})
export class Banner {
  readonly look = input<'warning' | 'danger'>('warning');
}
