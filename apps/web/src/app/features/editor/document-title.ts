import {
  afterNextRender,
  Component,
  computed,
  effect,
  type ElementRef,
  inject,
  Injector,
  input,
  type OnInit,
  output,
  signal,
  viewChild,
} from '@angular/core';
import { Title } from '@angular/platform-browser';
import { nameOf } from '../../core/documents/document-name';
import { LibraryStore } from '../../core/documents/library-store';
import { notRenamed } from '../../shared/forms';

/** The document's name in the title bar. A click renames it. */
@Component({
  selector: 'if-document-title',
  template: `
    @if (editing()) {
      <input
        #field
        class="ui-strong h-8 w-80 max-w-full rounded-control border border-control bg-page px-2 focus-visible:-outline-offset-1 max-md:h-11 max-md:text-[16px]"
        aria-label="Name"
        placeholder="Untitled document"
        autocomplete="off"
        maxlength="255"
        [value]="title()"
        [readOnly]="saving()"
        (keydown.enter)="save(true)"
        (keydown.escape)="cancel()"
        (blur)="save(false)"
      />
    } @else if (name(); as name) {
      <h1 class="ui-strong min-w-0">
        @if (canRename()) {
          <button
            #button
            type="button"
            class="block h-8 max-w-full cursor-text truncate rounded-control px-2 hover:bg-hover max-md:h-11 pointer-coarse:h-11"
            [title]="'Rename “' + name + '”'"
            (click)="edit()"
          >
            {{ name }}
          </button>
        } @else {
          <span class="block truncate px-2" [title]="name">{{ name }}</span>
        }
      </h1>
    }
  `,
  host: { class: 'min-w-0' },
})
export class DocumentTitle implements OnInit {
  readonly documentId = input.required<string>();
  readonly canRename = input(false);
  /** Asks again for a name that couldn't be loaded. */
  readonly connected = input(false);
  /** Why renaming didn't work, or empty when it did. */
  readonly problem = output<string>();

  private readonly store = inject(LibraryStore);
  private readonly injector = inject(Injector);
  private readonly field = viewChild<ElementRef<HTMLInputElement>>('field');
  private readonly button = viewChild<ElementRef<HTMLButtonElement>>('button');

  /** Null while it isn't known. */
  protected readonly title = signal<string | null>(null);
  protected readonly name = computed(() => {
    const title = this.title();
    return title === null ? null : nameOf({ title });
  });
  protected readonly editing = signal(false);
  protected readonly saving = signal(false);
  /** The name is the server's, not only one remembered from the library. */
  private confirmed = false;

  constructor() {
    const tab = inject(Title);
    effect(() => {
      const name = this.name();
      if (name) tab.setTitle(`${name} - Inkframe`);
    });
    effect(() => {
      if (this.connected() && !this.confirmed) void this.load();
    });
  }

  ngOnInit(): void {
    this.title.set(this.store.find(this.documentId())?.title ?? null);
    void this.load();
  }

  protected edit(): void {
    this.editing.set(true);
    afterNextRender(() => this.field()?.nativeElement.select(), { injector: this.injector });
  }

  protected cancel(returnFocus = true): void {
    this.problem.emit('');
    this.close(returnFocus);
  }

  protected async save(returnFocus: boolean): Promise<void> {
    // Removing the field also takes the focus from it.
    if (!this.editing() || this.saving()) return;
    const title = this.field()!
      .nativeElement.value.replace(/\p{Cc}/gu, ' ')
      .trim();
    if (title === '' || title === this.title()) return this.cancel(returnFocus);

    this.saving.set(true);
    try {
      const document = await this.store.rename(this.documentId(), title);
      this.confirmed = true;
      this.title.set(document.title);
      this.problem.emit('');
      this.close(returnFocus);
    } catch (error) {
      // The field stays open, so what was typed isn't lost.
      this.problem.emit(notRenamed(error));
    } finally {
      this.saving.set(false);
    }
  }

  private close(returnFocus: boolean): void {
    this.editing.set(false);
    if (returnFocus) {
      afterNextRender(() => this.button()?.nativeElement.focus(), { injector: this.injector });
    }
  }

  private async load(): Promise<void> {
    try {
      const { title } = await this.store.load(this.documentId());
      // Renamed here in the meantime.
      if (this.confirmed) return;
      this.confirmed = true;
      this.title.set(title);
    } catch {
      // The live connection says what is wrong, and this is asked again after it.
    }
  }
}
