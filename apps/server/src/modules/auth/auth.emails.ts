import type { Mail } from '../../common/config/email';

const verificationEmail = (to: string, url: string): Mail => ({
  to,
  subject: 'Verify your email for Inkframe',
  text: `Open this link to verify your email address:\n\n${url}\n\nIt works for one hour. If you didn't create an Inkframe account, ignore this email.`,
});

const resetPasswordEmail = (to: string, url: string): Mail => ({
  to,
  subject: 'Reset your Inkframe password',
  text: `Open this link to choose a new password:\n\n${url}\n\nIt works once, for one hour. If you didn't ask for this, ignore this email; your password stays the same.`,
});

/** Sent instead of telling the person who signed up that the address is taken. */
const existingAccountEmail = (to: string, appOrigin: string): Mail => ({
  to,
  subject: 'You already have an Inkframe account',
  text: `Someone tried to create an Inkframe account with this email address, but it already has one.\n\nIf it was you, sign in or reset your password: ${appOrigin}/signin\n\nIf it wasn't, ignore this email. Nothing has changed.`,
});

export { existingAccountEmail, resetPasswordEmail, verificationEmail };
