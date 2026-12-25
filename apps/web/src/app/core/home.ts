/** Set by the Angular build: see app.routes.ts. */
declare const ngDevMode: boolean;
declare const SHOW_DEV_PAGE: boolean;

/** Where a signed-in person starts. The library, once it exists. */
export const HOME = ngDevMode || SHOW_DEV_PAGE ? '/dev' : '/';

/** The page to open after signing in. Only a page of this app, whatever the link says. */
export const pageAfterSignIn = (next: string | undefined): string =>
  next && /^\/(?![/\\])/.test(next) ? next : HOME;
