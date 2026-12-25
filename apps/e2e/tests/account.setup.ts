import { expect, test as setup } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { linkInEmail } from './mail';
import { EMAIL_DOMAIN, sessionFile, webUrl } from '../settings';

// The real way in: sign up, open the link in the email, sign in.
setup('create an account', async ({ request }) => {
  const email = `${randomUUID()}@${EMAIL_DOMAIN}`;
  const password = `e2e-${randomUUID()}`;
  const post = (path: string, data: object) =>
    request.post(path, { data, headers: { origin: webUrl } });

  const signUp = await post('/api/auth/sign-up/email', { email, password, name: 'Test' });
  expect(signUp.ok()).toBe(true);

  await request.get(await linkInEmail(request, email, 'Verify'), { maxRedirects: 0 });

  const signIn = await post('/api/auth/sign-in/email', { email, password });
  expect(signIn.ok()).toBe(true);
  await request.storageState({ path: sessionFile });
});
