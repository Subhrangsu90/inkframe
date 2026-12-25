import {
  Component,
  computed,
  effect,
  inject,
  Injector,
  input,
  linkedSignal,
  type OnDestroy,
  type OnInit,
} from '@angular/core';
import { Router } from '@angular/router';
import { Editor } from '@inkframe-ui/editor';
import { createCollabPlugins } from '@inkframe-ui/editor/collab';
import { LiveDocument, type DocumentProblem } from '../../core/documents/live-document';
import type { SaveStatus } from '../../core/documents/save-tracker';
import { Button } from '../../shared/ui/button';

const labels: Record<SaveStatus, string> = {
  saved: 'Saved',
  saving: 'Saving…',
  offline: 'Offline',
  not_saved: 'Not saved',
};

const problems: Record<DocumentProblem, string> = {
  signed_out: 'You are signed out. Sign in again in another tab, and keep this one open.',
  no_access: "You don't have access to this document.",
  not_found: "This document doesn't exist.",
  outdated: 'Inkframe has been updated. Reload to keep editing.',
  too_large: 'This document is too large. Your latest changes are not saved.',
};

/** One document in the editor. Its look comes with the design step (Phase 0, step 8). */
@Component({
  selector: 'if-live-editor',
  imports: [Button, Editor],
  template: `
    @if (banner(); as text) {
      <p class="banner bg-warning-soft px-4 py-3">
        {{ text }}
        @if (doc.problem() === 'outdated') {
          <button type="button" ifButton (click)="reload()">Reload</button>
        } @else if (doc.problem() === 'signed_out') {
          <a class="link" href="/signin" target="_blank">Sign in</a>
        }
      </p>
    }
    @if (doc.opened()) {
      <p class="save-status ui-caption px-4 py-2 text-muted">{{ label() }}</p>
      <ink-editor
        class="doc-normal mx-auto my-6 max-w-3xl bg-page p-12 shadow-page"
        [plugins]="plugins"
        [readOnly]="doc.readOnly()"
      />
    } @else if (!banner()) {
      <p class="p-4 text-muted">Opening…</p>
    }
    <p class="announcement" role="status">{{ announcement() }}</p>
  `,
  styles: `
    .announcement {
      position: absolute;
      width: 1px;
      height: 1px;
      overflow: hidden;
      clip-path: inset(50%);
    }
  `,
  host: { '(window:beforeunload)': 'warnBeforeUnload($event)' },
})
export class LiveEditor implements OnInit, OnDestroy {
  /** Read once. For another document, create another editor. */
  readonly documentId = input.required<string>();

  private readonly router = inject(Router);
  private readonly injector = inject(Injector);
  protected doc!: LiveDocument;
  protected plugins: ReturnType<typeof createCollabPlugins> = [];

  protected readonly label = computed(() =>
    this.doc.viewOnly() && !this.doc.hasUnsaved() ? 'View only' : labels[this.doc.status()],
  );

  /** One at a time, the most serious first. */
  protected readonly banner = computed(() => {
    const problem = this.doc.problem();
    if (problem === 'outdated' && this.doc.hasUnsaved()) {
      return "Inkframe has been updated, and your latest changes aren't saved. Copy them before you reload.";
    }
    if (problem) return problems[problem];
    if (this.doc.status() === 'offline') {
      return this.doc.opened()
        ? "You're offline. Keep this tab open. Your changes will be saved when you're back online."
        : "The document can't be reached. Trying again…";
    }
    if (this.doc.status() === 'not_saved') {
      return "Your latest changes aren't saved yet. Keep this tab open while Inkframe tries again.";
    }
    return null;
  });

  /** Screen readers hear only when saving stops working, and when it works again. */
  protected readonly announcement = linkedSignal<SaveStatus, string>({
    source: () => this.doc.status(),
    computation: (status, previous) => {
      if (status === 'offline' || status === 'not_saved') return labels[status];
      const before = previous?.value ?? '';
      return status === 'saved' && before !== '' ? labels.saved : before;
    },
  });

  ngOnInit(): void {
    this.doc = new LiveDocument(this.documentId());
    this.plugins = createCollabPlugins(this.doc.ydoc);

    // Before the document opens there is nothing to lose, so the person signs in
    // here and comes back.
    effect(
      () => {
        if (this.doc.problem() === 'signed_out' && !this.doc.opened()) {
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
    return this.doc.hasUnsaved();
  }

  protected reload(): void {
    location.reload();
  }

  /** The edits exist only in this tab, so closing it would lose them. */
  protected warnBeforeUnload(event: BeforeUnloadEvent): void {
    if (this.hasUnsaved()) event.preventDefault();
  }
}
