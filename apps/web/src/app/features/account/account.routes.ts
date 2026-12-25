import { Routes } from '@angular/router';
import { ResetPage } from './pages/reset-page';
import { SignInPage } from './pages/sign-in-page';
import { SignUpPage } from './pages/sign-up-page';

export const accountRoutes: Routes = [
  { path: 'signin', title: 'Sign in - nib0', component: SignInPage },
  { path: 'signup', title: 'Create an account - nib0', component: SignUpPage },
  { path: 'reset', title: 'Reset your password - nib0', component: ResetPage },
];
