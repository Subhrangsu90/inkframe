import { expect, type APIRequestContext } from '@playwright/test';
import { mailUrl } from '../settings';

/** Waits for an email, and returns the link in the newest one with this subject. */
export const linkInEmail = async (request: APIRequestContext, to: string, subject: string) => {
  let link: string | undefined;
  await expect(async () => {
    const found = await request.get(`${mailUrl}/api/v1/search`, {
      params: { query: `to:${to} subject:${subject}` },
    });
    const id = ((await found.json()) as { messages: { ID: string }[] }).messages[0]?.ID;
    expect(id).toBeDefined();
    const mail = await request.get(`${mailUrl}/api/v1/message/${id}`);
    link = /https?:\S+/.exec(((await mail.json()) as { Text: string }).Text)?.[0];
    expect(link).toBeDefined();
  }).toPass();
  return link!;
};
