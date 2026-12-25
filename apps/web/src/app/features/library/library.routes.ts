import { Routes } from '@angular/router';
import { LibraryPage } from './library-page';

export const libraryRoutes: Routes = [
  { path: '', title: 'Documents - Inkframe', component: LibraryPage, data: { place: 'all' } },
  { path: 'trash', title: 'Trash - Inkframe', component: LibraryPage, data: { place: 'trash' } },
];
