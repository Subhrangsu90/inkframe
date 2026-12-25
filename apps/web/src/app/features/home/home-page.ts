import { Component } from '@angular/core';

/**
 * The landing page, until its design comes. Prerendered, so its links are plain ones:
 * for `routerLink` Angular adds an inline script (see app.routes.server.ts).
 */
@Component({
  selector: 'app-home-page',
  template: `
    <main class="mx-auto grid max-w-3xl gap-4 px-4 py-16">
      <h1 class="ui-display">nib0</h1>
      <p>Start from zero. Write together.</p>
      <p
        class="flex gap-4 *:inline-flex *:items-center max-md:*:min-h-(--nib-size-touch) pointer-coarse:*:min-h-(--nib-size-touch)"
      >
        <a class="link" href="/signin">Sign in</a>
        <a class="link" href="/signup">Create an account</a>
      </p>
    </main>
  `,
})
export class HomePage {}
