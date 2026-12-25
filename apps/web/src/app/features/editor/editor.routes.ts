import { Routes } from '@angular/router';
import { canLeaveEditor, EditorPage } from './pages/editor-page';

export const editorRoutes: Routes = [
  {
    path: '',
    title: 'Document - nib0',
    component: EditorPage,
    canDeactivate: [canLeaveEditor],
  },
];
