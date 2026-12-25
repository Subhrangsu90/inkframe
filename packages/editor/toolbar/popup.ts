import { signal } from '@angular/core';

/** Between a list and the edges of the window. */
const GAP = 8;

/**
 * Where a list opens below its control in the toolbar. It closes when the person
 * presses elsewhere, or when the control moves away from it.
 */
export class Popup {
  /** Null while it is closed. */
  readonly place = signal<{ top: number; left: number; height: number } | null>(null);
  private opened?: AbortController;

  constructor(private readonly host: HTMLElement) {}

  /** `onKey` gets every key before the editor does. */
  open(control: HTMLElement, width: number, onKey?: (event: KeyboardEvent) => void): void {
    const { left, bottom } = control.getBoundingClientRect();
    const top = bottom + GAP / 2;
    this.place.set({
      top,
      left: Math.max(GAP, Math.min(left, innerWidth - width - GAP)),
      height: Math.max(120, innerHeight - top - GAP),
    });

    this.opened?.abort();
    this.opened = new AbortController();
    const { signal } = this.opened;
    const outside = ({ target }: Event) => {
      if (!this.host.contains(target as Node)) this.close();
    };
    if (onKey) document.addEventListener('keydown', onKey, { signal, capture: true });
    document.addEventListener('pointerdown', outside, { signal, capture: true });
    // The event of a scroll that ended before the press can still arrive after it.
    const moved = (event: Event) => {
      const now = control.getBoundingClientRect();
      if (now.left !== left || now.bottom !== bottom) outside(event);
    };
    window.addEventListener('scroll', moved, { signal, capture: true });
    window.addEventListener('resize', () => this.close(), { signal });
  }

  close(): void {
    this.opened?.abort();
    this.place.set(null);
  }
}
