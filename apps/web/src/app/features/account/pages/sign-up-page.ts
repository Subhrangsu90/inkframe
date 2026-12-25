import { Component, input, signal } from '@angular/core';
import { form, FormField, FormRoot, required } from '@angular/forms/signals';
import { RouterLink } from '@angular/router';
import { pageAfterSignIn } from '../../../core/home';
import { focusFirstError } from '../../../shared/forms';
import { Button } from '../../../shared/ui/button';
import { Field } from '../../../shared/ui/field';
import {
  askAuth,
  emailRules,
  newPasswordRules,
  PASSWORD_HELP,
  passwordRefusal,
} from '../account-form';
import { AccountFrame } from '../account-frame';
import { GoogleButton } from '../google-button';
import { FormError } from '../../../shared/ui/form-error';

/** `/signup` */
@Component({
  selector: 'if-sign-up-page',
  imports: [AccountFrame, Button, Field, FormError, FormField, FormRoot, GoogleButton, RouterLink],
  template: `
    @if (sent()) {
      <!-- The same for an address that has an account: its owner gets another email. -->
      <if-account-frame heading="Check your email">
        <p>
          We've sent an email to <strong>{{ form.email().value() }}</strong>. Open the link in it to
          continue.
        </p>
        <p class="text-muted">
          Nothing there? Look in your spam folder. Signing in also sends you a new link.
        </p>
        <p><a class="link" routerLink="/signin" [queryParams]="{ next: next() }">Sign in</a></p>
      </if-account-frame>
    } @else {
      <if-account-frame heading="Create an account">
        <if-google-button [next]="next()" />
        <form class="grid gap-4" [formRoot]="form">
          <if-field label="Name" autocomplete="name" [formField]="form.name" />
          <if-field label="Email" type="email" autocomplete="username" [formField]="form.email" />
          <if-field
            label="Password"
            type="password"
            autocomplete="new-password"
            [help]="passwordHelp"
            [formField]="form.password"
          />
          <if-form-error [form]="form" />
          <button type="submit" ifButton look="main" [busy]="form().submitting()">
            {{ form().submitting() ? 'Creating your account…' : 'Create account' }}
          </button>
        </form>
        <p class="text-center">
          Have an account?
          <a class="link" routerLink="/signin" [queryParams]="{ next: next() }">Sign in</a>
        </p>
      </if-account-frame>
    }
  `,
})
export class SignUpPage {
  readonly next = input<string>();
  protected readonly passwordHelp = PASSWORD_HELP;
  protected readonly sent = signal(false);

  protected readonly form = form(
    signal({ name: '', email: '', password: '' }),
    (path) => {
      required(path.name, { message: 'Enter your name. People you work with see it.' });
      emailRules(path.email);
      newPasswordRules(path.password);
    },
    {
      submission: {
        action: async (field) => {
          const next = pageAfterSignIn(this.next());
          const error = await askAuth(
            '/sign-up/email',
            {
              ...field().value(),
              callbackURL: `/signin?${new URLSearchParams({ verified: '1', next })}`,
            },
            (code) => passwordRefusal(code, field.password),
          );
          if (!error) this.sent.set(true);
          return error;
        },
        onInvalid: focusFirstError,
      },
    },
  );
}
