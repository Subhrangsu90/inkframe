import { Routes } from '@angular/router';
import { HomePage } from './features/home/home-page';

export const routes: Routes = [
  { path: '', pathMatch: 'full', title: 'Inkframe', component: HomePage },
  {
    path: 'docs',
    loadChildren: () => import('./features/library/library.routes').then((m) => m.libraryRoutes),
  },
  {
    path: 'doc/:id',
    // Lazy, so the editor isn't part of the first load (product plan, 9.2).
    loadChildren: () => import('./features/editor/editor.routes').then((m) => m.editorRoutes),
  },
  {
    path: '',
    loadChildren: () => import('./features/account/account.routes').then((m) => m.accountRoutes),
  },
];
