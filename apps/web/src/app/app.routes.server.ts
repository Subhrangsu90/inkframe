import { RenderMode, ServerRoute } from '@angular/ssr';

/** The same conditions as for the page itself: see app.routes.ts. */
declare const ngDevMode: boolean;
declare const SHOW_DEV_PAGE: boolean;

// Only pages without buttons or forms can be prerendered. For the others Angular
// adds an inline script, which the security policy in vercel.ts blocks.
const devRoutes: ServerRoute[] =
  ngDevMode || SHOW_DEV_PAGE ? [{ path: 'dev', renderMode: RenderMode.Client }] : [];

export const serverRoutes: ServerRoute[] = [
  {
    path: 'doc/:id',
    renderMode: RenderMode.Client,
  },
  ...devRoutes,
  { path: 'signin', renderMode: RenderMode.Client },
  { path: 'signup', renderMode: RenderMode.Client },
  { path: 'reset', renderMode: RenderMode.Client },
  {
    path: '**',
    renderMode: RenderMode.Prerender,
  },
];
