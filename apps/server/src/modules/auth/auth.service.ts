import { PASSWORD_MIN_LENGTH } from '@inkframe/contracts';
import { betterAuth } from 'better-auth';
import { drizzleAdapter } from 'better-auth/adapters/drizzle';
import { haveIBeenPwned } from 'better-auth/plugins/haveibeenpwned';
import { randomUUID } from 'node:crypto';
import { CLIENT_ADDRESS_HEADER } from '../../common/middleware/client-address.middleware';
import type { Db } from '../../common/config/db';
import type { Mail, SendMail } from '../../common/config/email';
import type { Config } from '../../common/config/env';
import { log } from '../../common/utils/logger';
import { existingAccountEmail, resetPasswordEmail, verificationEmail } from './auth.emails';
import * as tables from './auth.tables';

interface AuthOptions {
  config: Pick<Config, 'APP_ORIGIN' | 'AUTH_SECRET'>;
  db: Db;
  sendMail: SendMail;
}

/** Sign-up, sign-in, verification, password reset and sessions (product plan, 9.3). */
const createAuth = ({ config, db, sendMail }: AuthOptions) => {
  // Not awaited: waiting for the mail server would make an address that has an
  // account answer more slowly than one that hasn't. A lost email can be asked
  // for again.
  const sendLater = (mail: Mail) => {
    sendMail(mail).catch((error: unknown) => log.error('email could not be sent', { error }));
  };

  return betterAuth({
    appName: 'Inkframe',
    // The browser reaches the server through the app's own domain, so this is
    // also the only trusted origin, and cookies are `Secure` when it is https.
    baseURL: config.APP_ORIGIN,
    basePath: '/api/auth',
    secret: config.AUTH_SECRET,
    // Creating a user and their password is one transaction.
    database: drizzleAdapter(db, { provider: 'pg', schema: tables, transaction: true }),
    advanced: {
      database: { generateId: () => randomUUID() },
      // Better Auth turns this check off when NODE_ENV is `test`. Always keep it on.
      disableOriginCheck: false,
      // For the limits on signing in. No other header can be trusted.
      ipAddress: { ipAddressHeaders: [CLIENT_ADDRESS_HEADER] },
    },
    telemetry: { enabled: false },

    emailAndPassword: {
      enabled: true,
      minPasswordLength: PASSWORD_MIN_LENGTH,
      // No session before the email is verified. This also makes signing up with
      // a known address answer the same as with a new one.
      requireEmailVerification: true,
      revokeSessionsOnPasswordReset: true,
      onExistingUserSignUp: async ({ user }) => {
        sendLater(existingAccountEmail(user.email, config.APP_ORIGIN));
      },
      sendResetPassword: async ({ user, token }) => {
        const url = new URL('/reset', config.APP_ORIGIN);
        url.searchParams.set('token', token);
        sendLater(resetPasswordEmail(user.email, url.href));
      },
    },
    emailVerification: {
      sendOnSignUp: true,
      sendOnSignIn: true,
      sendVerificationEmail: async ({ user, url }) => {
        sendLater(verificationEmail(user.email, url));
      },
    },
    // A reset token is only useful to whoever got the email, not to someone who
    // reads the database.
    verification: { storeIdentifier: 'hashed' },

    // Refuses known breached passwords. Only five characters of a hash leave the
    // server. If the service is down, choosing a password fails; signing in works.
    plugins: [haveIBeenPwned()],
  });
};

type Auth = ReturnType<typeof createAuth>;

export { createAuth };
export type { Auth };
