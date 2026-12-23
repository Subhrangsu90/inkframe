import { Routes } from '@angular/router';

export const routes: Routes = [
  // The landing page. It needs a route of its own to be prerendered.
  { path: '', pathMatch: 'full', children: [] },
  {
    path: 'doc/:id',
    // Lazy, so the editor isn't part of the first load (product plan, 9.2).
    loadChildren: () => import('./features/editor/editor.routes').then((m) => m.editorRoutes),
  },
];
