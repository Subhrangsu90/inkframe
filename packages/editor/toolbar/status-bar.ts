import {
  Component,
  computed,
  DestroyRef,
  effect,
  inject,
  input,
  signal,
  untracked,
} from '@angular/core';
import { countSelected, countText, type EditorService, type TextCount } from '@nib0-ui/editor/core';

/** The counts follow what people type, but are no part of the work for each key. */
const DELAY = 300;
const WORDS_PER_MINUTE = 240;

/** `toLocaleString` does the same, but its first use takes a slow phone 0.2 s. */
const withCommas = (count: number) => String(count).replace(/\B(?=(\d{3})+$)/g, ',');

const amount = (count: number, one: string) =>
  `${withCommas(count)} ${count === 1 ? one : `${one}s`}`;

/** How long the text is, or the selected part of it. Phones have no room for it. */
@Component({
  selector: 'nib-status-bar',
  template: `
    @if (shown(); as shown) {
      <span>{{ shown.words }}</span>
      <span>{{ shown.characters }}</span>
      @if (shown.time) {
        <span>{{ shown.time }}</span>
      }
    }
  `,
  styles: `
    :host {
      display: flex;
      align-items: center;
      gap: var(--nib-space-4);
      box-sizing: border-box;
      height: var(--nib-size-statusbar);
      padding: 0 var(--nib-space-3);
      border-top: 1px solid var(--nib-line);
      background: var(--nib-panel);
      color: var(--nib-muted);
      font: var(--text-ui-caption);
      white-space: nowrap;
    }
    @media (width < 768px) {
      :host {
        display: none;
      }
    }
  `,
})
export class StatusBar {
  /** `editor.service` of the `<nib-editor>` it counts. */
  readonly service = input<EditorService>();

  private readonly counts = signal<{ all: TextCount; selected: TextCount | null } | null>(null);
  private timer?: ReturnType<typeof setTimeout>;

  protected readonly shown = computed(() => {
    const counts = this.counts();
    if (!counts) return null;
    const { all, selected } = counts;
    const { words, characters } = selected ?? all;
    const minutes = Math.max(1, Math.round(words / WORDS_PER_MINUTE));
    return {
      words: amount(words, 'word') + (selected ? ' selected' : ''),
      characters: amount(characters, 'character'),
      time: !selected && words ? `${minutes} min read` : '',
    };
  });

  constructor() {
    effect(() => {
      const state = this.service()?.state();
      if (!state) this.counts.set(null);
      else if (!untracked(this.counts)) this.count();
      else this.timer ??= setTimeout(() => this.count(), DELAY);
    });
    inject(DestroyRef).onDestroy(() => clearTimeout(this.timer));
  }

  private count(): void {
    this.timer = undefined;
    const state = untracked(() => this.service()?.state());
    this.counts.set(
      state
        ? { all: countText(state.doc), selected: countSelected(state.doc, state.selection) }
        : null,
    );
  }
}
