import { Component, input, signal } from '@angular/core';
import { ApiError, callApi } from '../../core/api';
import { pageAfterSignIn } from '../../core/home';
import { Button } from '../../shared/ui/button';
import { authProblem } from './account-form';

/** What the server or Google answers when it didn't work: `/signin?google=1&error=…`. */
export const googleProblem = (code: string): string => {
  switch (code) {
    case 'access_denied':
      return 'You cancelled signing in with Google.';
    case 'account_not_linked':
      return 'This email already has an account, but its address isn\'t verified yet. Choose "Forgot password?" to set a new password, then sign in with it to verify the address.';
    case 'email_not_verified':
      return "Google hasn't verified this email address. We've sent you an email to verify it.";
    default:
      return "Signing in with Google didn't work. Try again.";
  }
};

/** "Continue with Google", for signing in and for a new account, and the line under it. */
@Component({
  selector: 'app-google-button',
  imports: [Button],
  template: `
    <button type="button" appButton class="w-full" [busy]="busy()" (click)="go()">
      @if (!busy()) {
        <img src="/google-logo.png" width="18" height="18" alt="" class="mr-1" />
      }
      Continue with Google
    </button>
    @if (problem(); as text) {
      <p class="text-danger" role="alert">{{ text }}</p>
    }
    <div
      class="flex items-center gap-3 text-muted before:h-px before:flex-1 before:bg-line after:h-px after:flex-1 after:bg-line"
    >
      or
    </div>
  `,
  host: {
    class: 'grid gap-4',
    // Back from Google with the browser's button: the page may still be waiting.
    '(window:pageshow)': 'busy.set(false)',
  },
})
export class GoogleButton {
  /** The page the person was opening. */
  readonly next = input<string>();
  protected readonly busy = signal(false);
  protected readonly problem = signal('');

  protected async go(): Promise<void> {
    if (this.busy()) return;
    this.busy.set(true);
    this.problem.set('');
    const next = pageAfterSignIn(this.next());
    try {
      const { url } = (await callApi('POST', '/api/auth/sign-in/social', {
        provider: 'google',
        callbackURL: next,
        errorCallbackURL: `/signin?${new URLSearchParams({ google: '1', next })}`,
      })) as { url: string };
      location.assign(url);
    } catch (error) {
      this.problem.set(
        error instanceof ApiError && error.code === 'PROVIDER_NOT_FOUND'
          ? "Signing in with Google isn't set up here."
          : authProblem(error),
      );
      this.busy.set(false);
    }
  }
}
