import { Routes } from '@angular/router';

/** Set by the Angular build: true in development, removed with its code in production. */
declare const ngDevMode: boolean;

const devRoutes: Routes = ngDevMode
  ? [{ path: 'dev', loadComponent: () => import('./features/dev/dev-page').then((m) => m.DevPage) }]
  : [];

export const routes: Routes = [
  // The landing page. It needs a route of its own to be prerendered.
  { path: '', pathMatch: 'full', children: [] },
  {
    path: 'doc/:id',
    // Lazy, so the editor isn't part of the first load (product plan, 9.2).
    loadChildren: () => import('./features/editor/editor.routes').then((m) => m.editorRoutes),
  },
  ...devRoutes,
];
