import { afterNextRender, Component, inject, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Document, DocumentList } from '@inkframe/contracts';
import { ApiError, callApi } from '../../core/api';
import { Button } from '../../shared/ui/button';

/**
 * Stands in for the library until it is designed (Phase 0, step 8). Only in
 * development and staging builds: see app.routes.ts.
 */
@Component({
  selector: 'if-dev-page',
  imports: [Button, RouterLink],
  template: `
    <h1 class="ui-title">Documents</h1>
    @if (message(); as text) {
      <p role="status" class="rounded-surface bg-info-soft p-3">{{ text }}</p>
    }
    @if (email(); as address) {
      <p>Signed in as {{ address }}</p>
      <p class="flex gap-2">
        <button type="button" ifButton look="main" (click)="createDocument()">New document</button>
        <button type="button" ifButton (click)="signOut()">Sign out</button>
      </p>
      <ul class="grid gap-1">
        @for (document of documents(); track document.id) {
          <li>
            <a class="link" [routerLink]="['/doc', document.id]">{{
              document.title || document.id
            }}</a>
          </li>
        }
      </ul>
    }
  `,
  host: {
    class: 'mx-auto my-8 grid max-w-md gap-4 rounded-surface border border-line bg-page p-6',
  },
})
export class DevPage {
  private readonly router = inject(Router);
  protected readonly email = signal<string | null>(null);
  protected readonly documents = signal<Document[]>([]);
  protected readonly message = signal('');

  constructor() {
    afterNextRender(() => void this.run(() => this.load()));
  }

  protected signOut() {
    return this.run(async () => {
      await callApi('POST', '/api/auth/sign-out', {});
      await this.router.navigate(['/signin']);
    });
  }

  protected createDocument() {
    return this.run(async () => {
      const { id } = Document.parse(await callApi('POST', '/v1/documents', {}));
      await this.router.navigate(['/doc', id]);
    });
  }

  private async load(): Promise<void> {
    const session = (await callApi('GET', '/api/auth/get-session')) as {
      user: { email: string };
    } | null;
    if (!session) {
      await this.router.navigate(['/signin'], { replaceUrl: true });
      return;
    }
    this.email.set(session.user.email);
    this.documents.set(DocumentList.parse(await callApi('GET', '/v1/documents')).items);
  }

  private async run(work: () => Promise<void>): Promise<void> {
    this.message.set('');
    try {
      await work();
    } catch (error) {
      this.message.set(error instanceof ApiError ? error.message : 'The server is not running.');
    }
  }
}
