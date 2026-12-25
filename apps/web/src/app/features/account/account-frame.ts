import { afterNextRender, Component, ElementRef, input, viewChild } from '@angular/core';
import { RouterLink } from '@angular/router';

/** The design system's SignIn layout: a form, and a picture on wide screens. */
@Component({
  selector: 'if-account-frame',
  imports: [RouterLink],
  template: `
    <main class="grid place-items-center px-4 py-8">
      <div class="grid w-full max-w-86 gap-4">
        <a class="ui-title mb-4 justify-self-start" routerLink="/">Inkframe</a>
        <h1 #title class="ui-heading outline-none" tabindex="-1">{{ heading() }}</h1>
        <ng-content />
      </div>
    </main>
    <svg
      class="hidden h-full w-full lg:block"
      viewBox="0 0 680 720"
      preserveAspectRatio="xMidYMax slice"
      aria-hidden="true"
    >
      <rect class="fill-accent" x="-2000" y="-2000" width="4680" height="4720" />
      <rect class="fill-(--if-highlight-yellow)" x="424" y="-2000" width="2256" height="2256" />
      <rect class="fill-text" x="424" y="256" width="2256" height="464" />
      <rect class="fill-page" x="136" y="128" width="416" height="592" />
      <path
        class="stroke-control"
        stroke-width="8"
        d="M200 276h288M200 308h288M200 340h224M200 436h288M200 468h288M200 500h256M200 532h288M200 564h144"
      />
      <rect class="fill-control" x="200" y="208" width="184" height="24" />
      <rect class="fill-(--if-selection)" x="200" y="372" width="176" height="28" />
      <rect class="fill-accent-text" x="200" y="380" width="176" height="12" />
      <rect class="fill-accent-text" x="376" y="368" width="3" height="36" />
    </svg>
  `,
  host: { class: 'grid min-h-dvh bg-page lg:grid-cols-[minmax(520px,43%)_1fr]' },
})
export class AccountFrame {
  readonly heading = input.required<string>();
  private readonly title = viewChild.required<ElementRef<HTMLElement>>('title');

  constructor() {
    // Each step replaces the one the person was in, so screen readers go to its heading.
    afterNextRender(() => this.title().nativeElement.focus());
  }
}
