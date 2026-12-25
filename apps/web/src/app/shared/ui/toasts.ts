import { Component, inject, Injectable, signal } from '@angular/core';

interface Toast {
  id: number;
  text: string;
  undo?: () => void;
}

const SHORT_MS = 3_000;
const WITH_UNDO_MS = 8_000;
const MOST = 3;

/** Short confirmations. Never for an error the person must act on. */
@Injectable({ providedIn: 'root' })
export class Toasts {
  private readonly list = signal<readonly Toast[]>([]);
  readonly shown = this.list.asReadonly();
  private readonly timers = new Map<number, ReturnType<typeof setTimeout>>();
  private lastId = 0;

  show(text: string, undo?: () => void): void {
    const toast: Toast = { id: ++this.lastId, text, undo };
    for (const old of this.list().slice(0, 1 - MOST)) this.close(old.id);
    this.list.update((list) => [...list, toast]);
    this.start(toast);
  }

  close(id: number): void {
    this.hold(id);
    this.list.update((list) => list.filter((toast) => toast.id !== id));
  }

  /** Stops the clock while the pointer or the focus is on it. */
  hold(id: number): void {
    clearTimeout(this.timers.get(id));
    this.timers.delete(id);
  }

  start({ id, undo }: Toast): void {
    this.hold(id);
    this.timers.set(
      id,
      setTimeout(() => this.close(id), undo ? WITH_UNDO_MS : SHORT_MS),
    );
  }
}

@Component({
  selector: 'app-toasts',
  template: `
    @for (toast of toasts.shown(); track toast.id) {
      <div
        class="toast flex min-h-11 items-center gap-3 rounded-surface bg-text px-4 text-page shadow-menu"
        (mouseenter)="toasts.hold(toast.id)"
        (mouseleave)="toasts.start(toast)"
        (focusin)="toasts.hold(toast.id)"
        (focusout)="toasts.start(toast)"
      >
        {{ toast.text }}
        @if (toast.undo; as undo) {
          <button
            type="button"
            class="ui-strong h-8 cursor-pointer rounded-control px-2 underline focus-visible:outline-page"
            (click)="toasts.close(toast.id); undo()"
          >
            Undo
          </button>
        }
      </div>
    }
  `,
  host: {
    role: 'status',
    class:
      'pointer-events-none fixed inset-x-4 bottom-4 z-(--nib-layer-toast) grid justify-items-center gap-2 *:pointer-events-auto',
  },
})
export class ToastList {
  protected readonly toasts = inject(Toasts);
}
