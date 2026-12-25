import { Component, inject, input, linkedSignal, signal } from '@angular/core';
import { form, FormField, FormRoot } from '@angular/forms/signals';
import { Router, RouterLink } from '@angular/router';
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
import { FormError } from '../../../shared/ui/form-error';

type Step = 'ask' | 'sent' | 'choose' | 'expired';

/** `/reset` asks for the link by email. With the `token` from that link, it asks for a new password. */
@Component({
  selector: 'app-reset-page',
  imports: [AccountFrame, Button, Field, FormError, FormField, FormRoot, RouterLink],
  template: `
    @switch (step()) {
      @case ('ask') {
        <app-account-frame heading="Reset your password">
          <p>Enter your email address, and we'll send you a link to choose a new password.</p>
          <form class="grid gap-4" [formRoot]="request">
            <app-field
              label="Email"
              type="email"
              autocomplete="username"
              [formField]="request.email"
            />
            <app-form-error [form]="request" />
            <button type="submit" appButton look="main" [busy]="request().submitting()">
              {{ request().submitting() ? 'Sending…' : 'Send link' }}
            </button>
          </form>
          <p class="text-center"><a class="link" routerLink="/signin">Back to sign in</a></p>
        </app-account-frame>
      }
      @case ('sent') {
        <app-account-frame heading="Check your email">
          <p>If that address has an account, we've sent a link. It works for one hour.</p>
          <p><a class="link" routerLink="/signin">Back to sign in</a></p>
        </app-account-frame>
      }
      @case ('choose') {
        <app-account-frame heading="Choose a new password">
          <p>This signs you out on every device.</p>
          <form class="grid gap-4" [formRoot]="change">
            <app-field
              label="New password"
              type="password"
              autocomplete="new-password"
              [help]="passwordHelp"
              [formField]="change.password"
            />
            <app-form-error [form]="change" />
            <button type="submit" appButton look="main" [busy]="change().submitting()">
              {{ change().submitting() ? 'Changing…' : 'Change password' }}
            </button>
          </form>
        </app-account-frame>
      }
      @case ('expired') {
        <app-account-frame heading="This link doesn't work any more">
          <p>A link works once, for one hour. Your password hasn't changed.</p>
          <button type="button" appButton look="main" (click)="step.set('ask')">
            Get a new link
          </button>
        </app-account-frame>
      }
    }
  `,
})
export class ResetPage {
  readonly token = input<string>();

  private readonly router = inject(Router);
  protected readonly passwordHelp = PASSWORD_HELP;
  protected readonly step = linkedSignal<Step>(() => (this.token() ? 'choose' : 'ask'));

  protected readonly request = form(signal({ email: '' }), (path) => emailRules(path.email), {
    submission: {
      action: async (field) => {
        const error = await askAuth('/request-password-reset', field().value());
        if (!error) this.step.set('sent');
        return error;
      },
      onInvalid: focusFirstError,
    },
  });

  protected readonly change = form(
    signal({ password: '' }),
    (path) => newPasswordRules(path.password),
    {
      submission: {
        action: async (field) => {
          let expired = false;
          const error = await askAuth(
            '/reset-password',
            { token: this.token(), newPassword: field.password().value() },
            (code) => {
              expired = code === 'INVALID_TOKEN';
              return passwordRefusal(code, field.password);
            },
          );
          if (expired) {
            this.step.set('expired');
            return undefined;
          }
          if (!error) {
            await this.router.navigate(['/signin'], {
              queryParams: { reset: 1 },
              // The used link shouldn't stay in the history.
              replaceUrl: true,
            });
          }
          return error;
        },
        onInvalid: focusFirstError,
      },
    },
  );
}
