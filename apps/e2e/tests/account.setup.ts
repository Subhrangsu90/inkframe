import { expect, test as setup } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { EMAIL_DOMAIN, mailUrl, sessionFile, webUrl } from '../settings';

// The real way in: sign up, open the link in the email, sign in.
setup('create an account', async ({ request }) => {
  const email = `${randomUUID()}@${EMAIL_DOMAIN}`;
  const password = `e2e-${randomUUID()}`;
  const post = (path: string, data: object) =>
    request.post(path, { data, headers: { origin: webUrl } });

  const signUp = await post('/api/auth/sign-up/email', { email, password, name: 'Test' });
  expect(signUp.ok()).toBe(true);

  let link: string | undefined;
  await expect(async () => {
    const found = await request.get(`${mailUrl}/api/v1/search`, {
      params: { query: `to:${email}` },
    });
    const id = ((await found.json()) as { messages: { ID: string }[] }).messages[0]?.ID;
    expect(id).toBeDefined();
    const mail = await request.get(`${mailUrl}/api/v1/message/${id}`);
    link = /https?:\S+/.exec(((await mail.json()) as { Text: string }).Text)?.[0];
    expect(link).toBeDefined();
  }).toPass();
  await request.get(link!, { maxRedirects: 0 });

  const signIn = await post('/api/auth/sign-in/email', { email, password });
  expect(signIn.ok()).toBe(true);
  await request.storageState({ path: sessionFile });
});
