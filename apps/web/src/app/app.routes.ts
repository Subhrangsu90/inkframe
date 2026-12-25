import { Routes } from '@angular/router';
import { HomePage } from './features/home/home-page';

/** Set by the Angular build: true in development, removed with its code in production. */
declare const ngDevMode: boolean;
/** Set in angular.json, and to true for staging, until the library exists. */
declare const SHOW_DEV_PAGE: boolean;

const devRoutes: Routes =
  ngDevMode || SHOW_DEV_PAGE
    ? [
        {
          path: 'dev',
          loadComponent: () => import('./features/dev/dev-page').then((m) => m.DevPage),
        },
      ]
    : [];

export const routes: Routes = [
  { path: '', pathMatch: 'full', component: HomePage },
  {
    path: 'doc/:id',
    // Lazy, so the editor isn't part of the first load (product plan, 9.2).
    loadChildren: () => import('./features/editor/editor.routes').then((m) => m.editorRoutes),
  },
  ...devRoutes,
  {
    path: '',
    loadChildren: () => import('./features/account/account.routes').then((m) => m.accountRoutes),
  },
];
