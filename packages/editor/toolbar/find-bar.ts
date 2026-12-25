import {
  afterRenderEffect,
  ApplicationRef,
  Component,
  computed,
  effect,
  ElementRef,
  inject,
  input,
  linkedSignal,
  signal,
  untracked,
  viewChild,
} from '@angular/core';
import {
  closeSearch,
  currentMatch,
  findNext,
  findPrevious,
  replaceAllMatches,
  replaceMatch,
  searchOf,
  searchShortcuts,
  setSearch,
  showReplace,
  type EditorService,
  type Search,
} from '@nib0-ui/editor/core';
import { keydownHandler } from 'prosemirror-keymap';
import { BUTTON_STYLES } from './button-styles';
import { scrollToText } from './scroll-to-text';
import { shortcutText } from './shortcut';

const pressShortcut = keydownHandler({ ...searchShortcuts });
let bars = 0;

/**
 * Finds and replaces text. It opens under the toolbar and never covers the page. The
 * match people are at is the selection of the text, so typing goes on there afterwards.
 */
@Component({
  selector: 'nib-find-bar',
  template: `
    @if (mode()) {
      <div class="part">
        <label [for]="id">Find</label>
        <input
          #field
          type="text"
          autocomplete="off"
          autocapitalize="none"
          spellcheck="false"
          enterkeyhint="search"
          [id]="id"
          [value]="query().text"
          [attr.aria-describedby]="id + '-count'"
          (input)="look(field.value, query().matchCase)"
          (keydown.enter)="step($event, findNext)"
          (keydown.shift.enter)="step($event, findPrevious)"
        />
        <span class="steps">
          <button
            type="button"
            aria-label="Previous match"
            [title]="'Previous match (' + keys.previous + ')'"
            [attr.aria-disabled]="matches().length ? null : true"
            (click)="step($event, findPrevious)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m18 15-6-6-6 6" /></svg>
          </button>
          <button
            type="button"
            aria-label="Next match"
            [title]="'Next match (' + keys.next + ')'"
            [attr.aria-disabled]="matches().length ? null : true"
            (click)="step($event, findNext)"
          >
            <svg viewBox="0 0 24 24" aria-hidden="true"><path d="m6 9 6 6 6-6" /></svg>
          </button>
        </span>
        <span class="count" role="status" [id]="id + '-count'">{{ count() }}</span>
      </div>
      <div class="part options">
        <label class="switch">
          <input
            #matchCase
            type="checkbox"
            role="switch"
            [checked]="query().matchCase"
            (change)="look(query().text, matchCase.checked)"
          />
          Match case
        </label>
        @if (canReplace()) {
          <button
            type="button"
            class="more"
            [attr.aria-expanded]="mode() === 'replace'"
            [attr.aria-controls]="mode() === 'replace' ? id + '-replace' : null"
            (click)="toggleReplace()"
          >
            Replace
            <svg viewBox="0 0 24 24" aria-hidden="true">
              <path [attr.d]="mode() === 'replace' ? 'm18 15-6-6-6 6' : 'm6 9 6 6 6-6'" />
            </svg>
          </button>
        }
      </div>
      @if (canReplace() && mode() === 'replace') {
        <div class="part" role="group" aria-label="Replace" [id]="id + '-replace'">
          <label [for]="id + '-with'">Replace with</label>
          <input
            #replacement
            type="text"
            autocomplete="off"
            autocapitalize="none"
            [id]="id + '-with'"
            [value]="text()"
            (input)="text.set(replacement.value)"
            (keydown.enter)="replace($event)"
          />
          <span class="steps">
            <button
              type="button"
              class="text"
              [attr.aria-disabled]="matches().length ? null : true"
              (click)="replace($event)"
            >
              Replace one
            </button>
            <button
              type="button"
              class="text"
              [attr.aria-disabled]="matches().length ? null : true"
              (click)="replaceAll()"
            >
              Replace all
            </button>
          </span>
        </div>
      }
      <button type="button" class="close" aria-label="Close" title="Close (Esc)" (click)="close()">
        <svg viewBox="0 0 24 24" aria-hidden="true"><path d="M18 6 6 18M6 6l12 12" /></svg>
      </button>
    }
  `,
  styles: [
    BUTTON_STYLES,
    `
      :host {
        position: relative;
        display: flex;
        flex-wrap: wrap;
        flex-shrink: 0;
        align-items: center;
        gap: var(--nib-space-2) var(--nib-space-4);
        /* Room for the button that closes it. */
        padding: var(--nib-space-2) 52px var(--nib-space-2) var(--nib-space-3);
        border-bottom: 1px solid var(--nib-line);
        background: var(--nib-panel);
        color: var(--nib-text);
        font: var(--text-ui-body);
      }
      :host(.closed) {
        display: none;
      }
      .part,
      .steps {
        display: flex;
        align-items: center;
        gap: var(--nib-space-2);
        min-width: 0;
      }
      .steps {
        flex: none;
      }
      .part > label:first-child:not(.switch) {
        flex: none;
        font: var(--text-ui-strong);
      }
      input[type='text'] {
        box-sizing: border-box;
        flex: 1 1 auto;
        width: 200px;
        min-width: 0;
        height: var(--nib-size-control);
        padding: 0 var(--nib-space-2);
        border: 1px solid var(--nib-control);
        border-radius: var(--nib-radius-control);
        background: var(--nib-page);
        color: var(--nib-text);
        font: var(--text-ui-body);
      }
      .count {
        flex: none;
        /* The rest stays in its place while the number changes. */
        min-width: 88px;
        color: var(--nib-muted);
        font: var(--text-ui-small);
        font-variant-numeric: tabular-nums;
      }
      .switch {
        display: inline-flex;
        flex: none;
        align-items: center;
        gap: var(--nib-space-2);
        height: var(--nib-size-control);
        cursor: pointer;
      }
      .switch input {
        flex: none;
        width: 36px;
        height: 20px;
        margin: 0;
        border: 1.5px solid var(--nib-control);
        border-radius: var(--nib-radius-full);
        appearance: none;
        background: radial-gradient(circle at center, var(--nib-control) 6px, transparent 6.5px) 0
          center / 18px 18px no-repeat var(--nib-page);
        cursor: pointer;
      }
      .switch input:checked {
        border-color: var(--nib-accent-text);
        background: radial-gradient(circle at center, var(--nib-on-accent) 6px, transparent 6.5px)
          right center / 18px 18px no-repeat var(--nib-accent);
      }
      .text,
      .more {
        gap: var(--nib-space-1);
        width: auto;
        padding: 0 var(--nib-space-3);
        font: var(--text-ui-strong);
        white-space: nowrap;
      }
      .text {
        border: 1px solid var(--nib-control);
        background: var(--nib-page);
      }
      .more {
        padding-right: var(--nib-space-2);
      }
      .close {
        position: absolute;
        top: var(--nib-space-2);
        right: var(--nib-space-3);
      }
      :is(input, button):focus-visible {
        outline: 2px solid var(--nib-accent-text);
        outline-offset: 2px;
      }
      @media (pointer: coarse), (width < 768px) {
        input[type='text'] {
          height: var(--nib-size-touch);
          font: var(--text-ui-input);
        }
        .switch {
          height: var(--nib-size-touch);
        }
        .text,
        .more {
          width: auto;
        }
      }
      /* Two rows, and two more to replace. */
      @media (width < 768px) {
        :host {
          gap: var(--nib-space-1) var(--nib-space-2);
          padding: var(--nib-space-1) var(--nib-space-2);
        }
        .part:not([role]) {
          display: contents;
        }
        .part[role] {
          flex: 1 1 100%;
          flex-wrap: wrap;
          gap: inherit;
        }
        .part:not([role]) .steps {
          gap: 0;
        }
        input[type='text'] {
          flex: 1 1 100px;
          width: 100px;
        }
        .close {
          position: static;
          order: 1;
          margin-left: calc(-1 * var(--nib-space-2));
        }
        .count,
        .switch,
        .more,
        .part[role] {
          order: 2;
        }
        .count {
          flex: 1 1 56px;
          min-width: 0;
        }
        .more {
          padding: 0 var(--nib-space-1) 0 var(--nib-space-2);
        }
      }
    `,
  ],
  host: {
    role: 'search',
    'aria-label': 'Find and replace',
    '[class.closed]': '!mode()',
    '(keydown)': 'press($event)',
  },
})
export class FindBar {
  /** The `service` of the `<nib-editor>` this bar belongs to. */
  readonly service = input<EditorService | null | undefined>();

  protected readonly id = `nib-find-${++bars}`;
  protected readonly findNext = findNext;
  protected readonly findPrevious = findPrevious;
  protected readonly keys = {
    next: shortcutText('Mod-g'),
    previous: shortcutText('Mod-Shift-g'),
  };

  /** Which time of asking for the bar this is, or 0 while it is closed. */
  private readonly opened = computed(() => (this.mode() ? this.search()!.opened : 0));
  private focusedFor = 0;

  private readonly state = computed(() => this.service()?.state() ?? null);
  private readonly search = computed(() => {
    const state = this.state();
    return state && searchOf(state);
  });
  protected readonly mode = computed(() => this.search()?.mode ?? null);
  protected readonly query = computed(() => this.search()?.query ?? { text: '', matchCase: false });
  protected readonly matches = computed(() => this.search()?.matches ?? []);
  protected readonly canReplace = computed(() => this.service()?.readOnly() === false);
  protected readonly text = signal('');

  /** How many were replaced, until the search or the text changes. */
  private readonly replaced = linkedSignal<Search | null, number>({
    source: this.search,
    computation: () => 0,
  });
  protected readonly count = computed(() => {
    const state = this.state();
    const { length } = this.matches();
    if (this.replaced()) return `${this.replaced()} replaced`;
    if (!state || !this.query().text) return '';
    if (!length) return 'No matches';
    const at = currentMatch(state);
    if (at >= 0) return `${at + 1} of ${length}`;
    return length === 1 ? '1 match' : `${length} matches`;
  });

  private readonly app = inject(ApplicationRef);
  private readonly host = inject<ElementRef<HTMLElement>>(ElementRef).nativeElement;
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');

  constructor() {
    effect(() => {
      const field = this.field()?.nativeElement;
      const opened = this.opened();
      if (!opened || !field) return;
      this.focusedFor = opened;
      field.focus({ preventScroll: true });
      field.select();
    });
    effect((onCleanup) => {
      const dom = this.service()?.view()?.dom;
      if (!dom) return;
      const stop = new AbortController();
      // After ProseMirror, which runs the shortcut.
      dom.addEventListener('keydown', () => this.takeFocus(), { signal: stop.signal });
      onCleanup(() => stop.abort());
    });

    const shown = computed(() => this.search()?.shown ?? 0);
    afterRenderEffect(() => {
      if (!shown()) return;
      const view = untracked(() => this.service()?.view());
      if (view) scrollToText(view, view.state.selection);
    });
  }

  /**
   * Opens the search or goes to the next match, when the key is for that. For the page
   * around the editor: its keys only work while the focus is in the text.
   */
  press(event: KeyboardEvent): void {
    const view = this.service()?.view();
    if (!view || event.defaultPrevented) return;
    if (event.key === 'Escape' && this.host.contains(event.target as Node)) this.close();
    else if (!pressShortcut(view, event)) return;
    event.preventDefault();
    this.takeFocus();
  }

  /** Before the next key. Otherwise fast typing would end up in the text. */
  private takeFocus(): void {
    if (this.opened() > this.focusedFor) this.app.tick();
  }

  protected look(text: string, matchCase: boolean): void {
    this.service()?.look(setSearch({ text, matchCase }));
  }

  protected step(event: Event, command: typeof findNext): void {
    // Enter can also be the end of a letter that takes several keys.
    if (event instanceof KeyboardEvent && event.isComposing) return;
    event.preventDefault();
    this.service()?.look(command);
  }

  protected toggleReplace(): void {
    this.service()?.look(showReplace(this.mode() !== 'replace'));
  }

  protected replace(event: Event): void {
    event.preventDefault();
    this.service()?.run(replaceMatch(this.text()));
  }

  protected replaceAll(): void {
    const { length } = this.matches();
    if (this.service()?.run(replaceAllMatches(this.text()))) this.replaced.set(length);
  }

  protected close(): void {
    const service = this.service();
    service?.look(closeSearch);
    service?.focus();
  }
}
