import { RenderMode, ServerRoute } from '@angular/ssr';

// Only pages without buttons or forms can be prerendered. For the others Angular
// adds an inline script, which the security policy in vercel.ts blocks. Add them to
// the last route there too.
const clientPages = [
  'docs',
  'docs/trash',
  'docs/folder/:place',
  'doc/:id',
  'signin',
  'signup',
  'reset',
];

export const serverRoutes: ServerRoute[] = [
  ...clientPages.map((path): ServerRoute => ({ path, renderMode: RenderMode.Client })),
  { path: '**', renderMode: RenderMode.Prerender },
];
