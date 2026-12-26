import { Routes } from '@angular/router';
import { LibraryPage } from './library-page';

export const libraryRoutes: Routes = [
  { path: '', title: 'Documents - nib0', component: LibraryPage, data: { place: 'all' } },
  { path: 'trash', title: 'Trash - nib0', component: LibraryPage, data: { place: 'trash' } },
  // The page adds the folder's name to the title.
  { path: 'folder/:place', title: 'Folder - nib0', component: LibraryPage },
];
