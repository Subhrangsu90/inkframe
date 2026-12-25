import { Component, computed, inject, input, signal } from '@angular/core';
import { form, FormField, FormRoot, required } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
import { pageAfterSignIn } from '../../../core/home';
import { failure, focusFirstError } from '../../../shared/forms';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import { askAuth, emailRules } from '../account-form';
import { AccountFrame } from '../account-frame';
import { GoogleButton, googleProblem } from '../google-button';
import { FormError } from '../../../shared/ui/form-error';

/** `/signin`. The inputs come from the address. */
@Component({
  selector: 'app-sign-in-page',
  imports: [AccountFrame, Button, Field, FormError, FormField, FormRoot, GoogleButton, RouterLink],
  template: `
    @if (unverified()) {
      <app-account-frame heading="Verify your email first">
        <p>
          We've sent a new link to <strong>{{ form.email().value() }}</strong>. Open it, then sign
          in.
        </p>
        <button type="button" appButton (click)="unverified.set(false)">Back to sign in</button>
      </app-account-frame>
    } @else {
      <app-account-frame heading="Sign in">
        @if (notice(); as text) {
          <p class="rounded-surface bg-info-soft p-3" role="status">{{ text }}</p>
        }
        <app-google-button [next]="next()" />
        <form class="grid gap-4" [formRoot]="form">
          <app-field label="Email" type="email" autocomplete="username" [formField]="form.email" />
          <app-field
            label="Password"
            type="password"
            autocomplete="current-password"
            [formField]="form.password"
          >
            <a class="link" routerLink="/reset">Forgot password?</a>
          </app-field>
          <app-form-error [form]="form" />
          <button type="submit" appButton look="main" [busy]="form().submitting()">
            {{ form().submitting() ? 'Signing in…' : 'Sign in' }}
          </button>
        </form>
        <p class="text-center">
          New here?
          <a class="link" routerLink="/signup" [queryParams]="{ next: next() }">
            Create an account
          </a>
        </p>
      </app-account-frame>
    }
  `,
})
export class SignInPage {
  /** The page the person was opening. */
  readonly next = input<string>();
  /** Set by the link in the verification email, together with `error` when it failed. */
  readonly verified = input<string>();
  readonly error = input<string>();
  /** Set, with `error`, when signing in with Google didn't work. */
  readonly google = input<string>();
  /** Set after choosing a new password. */
  readonly reset = input<string>();

  private readonly router = inject(Router);
  protected readonly unverified = signal(false);

  protected readonly notice = computed(() => {
    const error = this.error();
    if (this.google() && error) return googleProblem(error);
    if (error) {
      return "That link doesn't work any more. Sign in, and we'll send you a new one if you need it.";
    }
    if (this.verified()) return 'Your email is verified. You can sign in now.';
    if (this.reset()) return 'Your password is changed. Sign in with the new one.';
    return this.next() ? 'Sign in to open this page.' : '';
  });

  protected readonly form = form(
    signal({ email: '', password: '' }),
    (path) => {
      emailRules(path.email);
      required(path.password, { message: 'Enter your password.' });
    },
    {
      submission: {
        action: async (field) => {
          const next = pageAfterSignIn(this.next());
          let unverified = false;
          const error = await askAuth(
            '/sign-in/email',
            {
              ...field().value(),
              // For the new verification link, if one is sent.
              callbackURL: `/signin?${new URLSearchParams({ verified: '1', next })}`,
            },
            (code) => {
              unverified = code === 'EMAIL_NOT_VERIFIED';
              return code === 'INVALID_EMAIL_OR_PASSWORD'
                ? failure("That email and password don't match.", field.password)
                : undefined;
            },
          );
          if (unverified) {
            this.unverified.set(true);
            return undefined;
          }
          if (!error) await this.router.navigateByUrl(next, { replaceUrl: true });
          return error;
        },
        onInvalid: focusFirstError,
      },
    },
  );
}
