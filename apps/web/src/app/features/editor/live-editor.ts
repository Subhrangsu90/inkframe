import {
  afterNextRender,
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  linkedSignal,
  signal,
  viewChild,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Editor } from '@nib0-ui/editor';
import { collaboration } from '@nib0-ui/editor/collab';
import {
  DEFAULT_EXTENSIONS,
  images,
  pressSearchKey,
  type EditorExtension,
} from '@nib0-ui/editor/core';
import { StatusBar, Toolbar } from '@nib0-ui/editor/toolbar';
// Loaded after the text. That works only when the class doesn't use them, except as types.
import {
  FindBar,
  FloatingMenu,
  ImageTools,
  LinkMenu,
  SlashMenu,
  TableTools,
} from '@nib0-ui/editor/toolbar/menus';
import { createImageStore } from '../../core/documents/image-store';
import { LiveDocument, type DocumentProblem } from '../../core/documents/live-document';
import type { SaveStatus as Status } from '../../core/documents/save-tracker';
import { Banner } from '../../shared/ui/banner';
import { Button } from '../../shared/ui/button';
import { Icon } from '../../shared/ui/icon';
import { DocumentTitle } from './document-title';
import { SaveStatus, statusLabels } from './save-status';

const problems: Record<DocumentProblem, string> = {
  signed_out: 'You are signed out. Sign in again in another tab, and keep this one open.',
  no_access: "You don't have access to this document.",
  not_found: "This document doesn't exist.",
  outdated: 'nib0 has been updated. Reload to keep editing.',
  too_large: 'This document is too large. Your latest changes are not saved.',
};

/** One document in the editor: the title bar, and the page on the desk. */
@Component({
  selector: 'app-live-editor',
  imports: [
    Banner,
    Button,
    DocumentTitle,
    Editor,
    FindBar,
    FloatingMenu,
    Icon,
    ImageTools,
    RouterLink,
    SaveStatus,
    LinkMenu,
    SlashMenu,
    StatusBar,
    TableTools,
    Toolbar,
  ],
  template: `
    <header
      class="flex h-(--nib-size-titlebar) shrink-0 items-center gap-2 border-b border-line bg-panel px-3 max-md:h-12 max-md:gap-1 max-md:px-1"
    >
      <a
        class="icon-button"
        routerLink="/docs"
        aria-label="Back to documents"
        title="Back to documents"
      >
        <app-icon name="back" />
      </a>
      <app-document-title
        [documentId]="documentId()"
        [canRename]="doc.opened() && !doc.readOnly()"
        [connected]="doc.opened() && doc.status() !== 'offline'"
        (problem)="renameProblem.set($event)"
      />
      @if (doc.opened() || doc.hasUnsaved()) {
        <app-save-status class="max-md:pr-2" [status]="shownStatus()" />
      }
    </header>

    @if (showToolbar()) {
      <nib-toolbar [service]="tools()" />
    }

    @defer (when tools()) {
      <nib-find-bar #findBar [service]="tools()" />
    }

    @if (banner(); as banner) {
      <app-banner
        class="shrink-0 md:mx-3 md:mt-3"
        [look]="banner.look"
        [attr.role]="doc.problem() || renameProblem() ? 'alert' : null"
      >
        {{ banner.text }}
        @if (doc.problem() === 'outdated') {
          <button type="button" appButton (click)="reload()">Reload</button>
        } @else if (doc.problem() === 'signed_out') {
          <a class="link" href="/signin" target="_blank">Sign in</a>
        }
      </app-banner>
    }

    <!-- Firefox makes what scrolls a Tab stop. Only a view-only page needs that, to scroll with the keys. -->
    <main
      class="min-h-0 flex-1 overflow-y-auto max-md:bg-page md:p-6"
      [attr.tabindex]="doc.readOnly() ? null : -1"
    >
      @if (doc.shown() && !cannotShow()) {
        <nib-editor
          class="doc-normal"
          [class]="sheet"
          [extensions]="extensions"
          [readOnly]="doc.readOnly()"
        />
      } @else if (!banner()) {
        <p class="sr-only">Opening…</p>
        <div aria-hidden="true" [class]="sheet">
          <div class="grid gap-3 max-md:px-4 max-md:py-5 md:p-24">
            <div class="skeleton h-4"></div>
            <div class="skeleton h-4"></div>
            <div class="skeleton h-4 w-2/3"></div>
          </div>
        </div>
      }
    </main>
    @if (editor() || !banner()) {
      <footer class="shrink-0">
        <nib-status-bar [service]="tools()" />
      </footer>
    }
    @defer (when tools()) {
      <nib-floating-menu [service]="tools()" />
      <nib-slash-menu [service]="tools()" />
      <nib-link-menu [service]="tools()" />
      <nib-table-tools [service]="tools()" />
      <nib-image-tools [service]="tools()" />
    }
    <p class="sr-only" role="status">{{ announcement() }}</p>
  `,
  host: {
    class: 'flex h-dvh flex-col bg-desk',
    '(window:beforeunload)': 'warnBeforeUnload($event)',
    '(window:keydown)': 'find($event)',
    '(window:dragover)': 'refuseFiles($event)',
    '(window:drop)': 'refuseFiles($event)',
  },
})
export class LiveEditor implements OnInit, OnDestroy {
  /** Read once. For another document, create another editor. */
  readonly documentId = input.required<string>();

  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected doc!: LiveDocument;
  protected extensions: readonly EditorExtension[] = [];

  /**
   * An A4 sheet with 1-inch margins, until page setup exists. The margins belong to
   * the text area, so a click in them puts the cursor on the nearest line. On phones
   * the page fills the screen.
   */
  protected readonly sheet =
    'mx-auto block bg-page md:min-h-[297mm] md:max-w-[210mm] md:shadow-page md:[&_.ProseMirror]:min-h-[297mm] md:[&_.ProseMirror]:p-24 max-md:[&_.ProseMirror]:min-h-[70dvh] max-md:[&_.ProseMirror]:px-4 max-md:[&_.ProseMirror]:py-5';

  /** The document has content this version doesn't know, from the start. */
  protected readonly cannotShow = signal(false);

  protected readonly editor = viewChild(Editor);
  private readonly isTextShown = signal(false);
  /** The text comes first. What works on it is loaded and drawn after it. */
  protected readonly tools = computed(() =>
    this.isTextShown() ? this.editor()?.service : undefined,
  );
  private readonly findBar = viewChild<FindBar>('findBar');
  /** Also while the document opens, so the page doesn't jump. */
  protected readonly showToolbar = computed(
    () => !this.doc.viewOnly() && (!!this.editor() || !this.banner()),
  );

  protected readonly renameProblem = signal('');
  /** Images in the text whose files the server doesn't have yet. */
  private readonly unsentImages = signal<'sending' | 'failed' | null>(null);
  protected readonly shownStatus = computed(() => {
    if (this.doc.viewOnly() && !this.doc.hasUnsaved()) return 'view_only';
    const status = this.doc.status();
    const images = this.unsentImages();
    if (!images || (status !== 'saved' && status !== 'saving')) return status;
    return images === 'failed' ? 'not_saved' : 'saving';
  });

  /** One at a time, the most serious first. */
  protected readonly banner = computed<{ look: 'warning' | 'danger'; text: string } | null>(() => {
    const problem = this.doc.problem();
    const status = this.doc.status();
    const look = status === 'not_saved' || problem === 'too_large' ? 'danger' : 'warning';
    if (problem === 'outdated' && this.doc.hasUnsaved()) {
      const text =
        "nib0 has been updated, and your latest changes aren't saved. Copy them before you reload.";
      return { look, text };
    }
    if (problem) return { look, text: problems[problem] };
    if (status === 'offline') {
      const text = this.doc.shown()
        ? "You're offline. Keep this tab open. Your changes will be saved when you're back online."
        : "The document can't be reached. Trying again…";
      return { look, text };
    }
    if (status === 'not_saved') {
      const text =
        "Your latest changes aren't saved yet. Keep this tab open while nib0 tries again.";
      return { look, text };
    }
    return this.renameProblem() ? { look, text: this.renameProblem() } : null;
  });

  /** Screen readers hear only when saving stops working, and when it works again. */
  protected readonly announcement = linkedSignal<Status, string>({
    source: () => this.doc.status(),
    computation: (status, previous) => {
      if (status === 'offline' || status === 'not_saved') return statusLabels[status];
      const before = previous?.value ?? '';
      return status === 'saved' && before !== '' ? statusLabels.saved : before;
    },
  });

  ngOnInit(): void {
    this.doc = new LiveDocument(this.documentId());
    this.extensions = [
      ...DEFAULT_EXTENSIONS,
      images(createImageStore(this.documentId()), {
        onUnfinished: (state) => this.unsentImages.set(state),
      }),
      collaboration(this.doc.ydoc, {
        onUnknownContent: (shown) => {
          this.cannotShow.set(!shown);
          this.doc.foundUnknownContent();
        },
      }),
    ];

    effect(
      () => {
        if (!this.editor()) return;
        // The timer starts in the frame that draws the text, so it ends after it.
        const show = () => setTimeout(() => this.isTextShown.set(true));
        afterNextRender(() => requestAnimationFrame(show), { injector: this.injector });
      },
      { injector: this.injector },
    );

    // Before the document opens there is nothing to lose, so the person signs in
    // here and comes back.
    effect(
      () => {
        if (this.doc.problem() === 'signed_out' && !this.doc.shown()) {
          void this.router.navigate(['/signin'], {
            queryParams: { next: `/doc/${this.documentId()}` },
            replaceUrl: true,
          });
        }
      },
      { injector: this.injector },
    );
  }

  ngOnDestroy(): void {
    this.doc.destroy();
  }

  hasUnsaved(): boolean {
    return this.doc.hasUnsaved() || this.unsentImages() !== null;
  }

  protected reload(): void {
    location.reload();
  }

  /** Ctrl+F searches the document wherever the focus is, but not behind a larger image. */
  protected find(event: KeyboardEvent): void {
    if (document.querySelector('dialog[open]')) return;
    const bar = this.findBar();
    const view = this.editor()?.service.view();
    if (bar) bar.press(event);
    // The bar is still loading. It opens, with the focus in it, as soon as it is there.
    else if (view && !event.defaultPrevented && pressSearchKey(view, event)) event.preventDefault();
  }

  /** A file dropped beside the text would open in the browser, and close the document. */
  protected refuseFiles(event: DragEvent): void {
    const { dataTransfer: data } = event;
    if (event.defaultPrevented || !data?.types.includes('Files')) return;
    event.preventDefault();
    data.dropEffect = 'none';
  }

  /** The edits exist only in this tab, so closing it would lose them. */
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsaved()) event.preventDefault();
  }
}
