import { Component } from '@angular/core';

/**
 * The landing page, until its design comes. Prerendered, so its links are plain ones:
 * for `routerLink` Angular adds an inline script (see app.routes.server.ts).
 */
@Component({
  selector: 'if-home-page',
  template: `
    <h1 class="ui-display">Inkframe</h1>
    <p class="flex gap-4">
      <a class="link" href="/signin">Sign in</a>
      <a class="link" href="/signup">Create an account</a>
    </p>
  `,
  host: { class: 'mx-auto grid max-w-3xl gap-4 px-4 py-16' },
})
export class HomePage {}
