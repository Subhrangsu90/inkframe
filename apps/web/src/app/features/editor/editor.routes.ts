import { Routes } from '@angular/router';
import { canLeaveEditor, EditorPage } from './pages/editor-page';

export const editorRoutes: Routes = [
  {
    path: '',
    title: 'Document - Inkframe',
    component: EditorPage,
    canDeactivate: [canLeaveEditor],
  },
];
