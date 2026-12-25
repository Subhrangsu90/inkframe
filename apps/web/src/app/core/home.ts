/** Where a signed-in person starts: the library. */
export const HOME = '/docs';

/** The page to open after signing in. Only a page of this app, whatever the link says. */
export const pageAfterSignIn = (next: string | undefined): string =>
  next && /^\/(?![/\\])/.test(next) ? next : HOME;
