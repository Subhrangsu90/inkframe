import { Component, computed, input } from '@angular/core';
import type { SaveStatus as Status } from '../../core/documents/save-tracker';
import { Icon, type IconName } from '../../shared/ui/icon';

export const statusLabels: Record<Status | 'view_only', string> = {
  saved: 'Saved',
  saving: 'Saving…',
  offline: 'Offline',
  not_saved: 'Not saved',
  view_only: 'View only',
};

const icons: Record<Status | 'view_only', IconName> = {
  saved: 'cloud-check',
  saving: 'refresh',
  offline: 'cloud-off',
  not_saved: 'alert',
  view_only: 'eye',
};

/** Whether the person's words are stored. The editor announces what matters of it. */
@Component({
  selector: 'app-save-status',
  imports: [Icon],
  template: `<app-icon [name]="icon()" />{{ label() }}`,
  host: {
    class: 'save-status ui-small inline-flex shrink-0 items-center gap-1 whitespace-nowrap',
    '[class]': 'color()',
  },
})
export class SaveStatus {
  readonly status = input.required<Status | 'view_only'>();
  protected readonly icon = computed(() => icons[this.status()]);
  protected readonly label = computed(() => statusLabels[this.status()]);
  protected readonly color = computed(() => {
    if (this.status() === 'offline') return 'text-warning';
    return this.status() === 'not_saved' ? 'text-danger' : 'text-muted';
  });
}
