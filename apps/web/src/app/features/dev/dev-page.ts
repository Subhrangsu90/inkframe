import { afterNextRender, Component, inject, isDevMode, signal } from '@angular/core';
import { Router, RouterLink } from '@angular/router';
import { Document, DocumentList } from '@inkframe/contracts';
import { ApiError, callApi } from '../../core/api';

/**
 * Stands in for the sign-in and library screens until they are designed (Phase 0,
 * step 8). Only in development and staging builds: see app.routes.ts. It uses the real
 * sign-in, so it opens nothing that the server would otherwise refuse.
 */
@Component({
  selector: 'if-dev-page',
  imports: [RouterLink],
  template: `
    <h2 class="ui-title">Development sign-in</h2>
    @if (message(); as text) {
      <p role="status" class="rounded-surface bg-info-soft p-3">{{ text }}</p>
    }
    @if (email(); as address) {
      <p>
        Signed in as {{ address }}
        <button
          type="button"
          class="h-8 rounded-control border border-control bg-page px-3 ui-strong hover:bg-hover"
          (click)="signOut()"
        >
          Sign out
        </button>
      </p>
      <button
        type="button"
        class="h-8 rounded-control bg-accent px-3 ui-strong text-on-accent hover:bg-accent-hover"
        (click)="createDocument()"
      >
        New document
      </button>
      <ul>
        @for (document of documents(); track document.id) {
          <li>
            <a class="text-accent-text underline" [routerLink]="['/doc', document.id]">{{
              document.title || document.id
            }}</a>
          </li>
        }
      </ul>
    } @else {
      <form class="grid gap-4" (submit)="signIn($event, address.value, password.value)">
        <p>
          <label class="ui-strong"
            >Email
            <input
              #address
              class="mt-1 block h-9 w-full rounded-control border border-control bg-page px-3 font-normal"
              type="email"
              autocomplete="username"
              required
          /></label>
        </p>
        <p>
          <label class="ui-strong">
            Password
            <input
              #password
              class="mt-1 block h-9 w-full rounded-control border border-control bg-page px-3 font-normal"
              type="password"
              autocomplete="current-password"
              minlength="8"
              required
            />
          </label>
        </p>
        <button
          type="submit"
          class="h-8 rounded-control bg-accent px-3 ui-strong text-on-accent hover:bg-accent-hover"
        >
          Sign in
        </button>
        <button
          type="button"
          class="h-8 rounded-control border border-control bg-page px-3 ui-strong hover:bg-hover"
          (click)="signUp(address.value, password.value)"
        >
          Create account
        </button>
      </form>
      @if (hasLocalMail) {
        <p>
          Emails arrive at
          <a class="text-accent-text underline" href="http://localhost:8025" target="_blank"
            >localhost:8025</a
          >.
        </p>
      }
    }
  `,
  host: {
    class: 'mx-auto my-8 grid max-w-md gap-4 rounded-surface border border-line bg-page p-6',
  },
})
export class DevPage {
  protected readonly hasLocalMail = isDevMode();
  private readonly router = inject(Router);
  protected readonly email = signal<string | null>(null);
  protected readonly documents = signal<Document[]>([]);
  protected readonly message = signal('');

  constructor() {
    afterNextRender(() => void this.run(() => this.load()));
  }

  protected signIn(event: Event, email: string, password: string) {
    event.preventDefault();
    return this.run(async () => {
      await callApi('POST', '/api/auth/sign-in/email', { email, password });
      await this.load();
    });
  }

  protected signUp(email: string, password: string) {
    return this.run(async () => {
      const name = email.split('@')[0] || email;
      const body = { email, password, name, callbackURL: '/dev' };
      await callApi('POST', '/api/auth/sign-up/email', body);
      this.message.set('Open the link in the email, then sign in here.');
    });
  }

  protected signOut() {
    return this.run(async () => {
      await callApi('POST', '/api/auth/sign-out', {});
      this.email.set(null);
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
    this.email.set(session?.user.email ?? null);
    if (session) {
      this.documents.set(DocumentList.parse(await callApi('GET', '/v1/documents')).items);
    }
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
