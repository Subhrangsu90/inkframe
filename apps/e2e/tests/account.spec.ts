import { expect, test, type Page } from '@playwright/test';
import { randomUUID } from 'node:crypto';
import { EMAIL_DOMAIN } from '../settings';
import { linkInEmail } from './mail';

// Signed out, unlike the other tests.
test.use({ storageState: { cookies: [], origins: [] } });

const newPerson = () => ({
  email: `${randomUUID()}@${EMAIL_DOMAIN}`,
  password: `e2e-${randomUUID()}`,
});
const heading = (page: Page) => page.getByRole('heading', { level: 1 });
const field = (page: Page, name: string) => page.getByRole('textbox', { name, exact: true });
const press = (page: Page, name: string) => page.getByRole('button', { name, exact: true }).click();

const signUp = async (page: Page, person: { email: string; password: string }) => {
  await field(page, 'Name').fill('Asha');
  await field(page, 'Email').fill(person.email);
  await field(page, 'Password').fill(person.password);
  await press(page, 'Create account');
  await expect(heading(page)).toHaveText('Check your email');
  // Screen readers continue at the new heading.
  await expect(heading(page)).toBeFocused();
};
const signIn = async (page: Page, person: { email: string; password: string }) => {
  await field(page, 'Email').fill(person.email);
  await field(page, 'Password').fill(person.password);
  await press(page, 'Sign in');
};

test('a new person signs up on the way to a document, and lands on it', async ({ page }) => {
  const person = newPerson();
  const path = `/doc/${randomUUID()}`;
  await page.goto(path);
  await expect(heading(page)).toHaveText('Sign in');

  await page.getByRole('link', { name: 'Create an account' }).click();
  await signUp(page, person);

  await page.goto(await linkInEmail(page.request, person.email, 'Verify'));
  await expect(page.getByRole('status')).toHaveText('Your email is verified. You can sign in now.');
  await signIn(page, person);
  await expect(page).toHaveURL(path);
  await expect(page.locator('.banner')).toHaveText("This document doesn't exist.");
});

test('signing in before the email is verified sends a new link', async ({ page }) => {
  const person = newPerson();
  await page.goto('/signup');
  await signUp(page, person);
  await page.getByRole('link', { name: 'Sign in' }).click();
  await signIn(page, person);
  await expect(heading(page)).toHaveText('Verify your email first');
});

test('says what is wrong with a form, and keeps the email', async ({ page }) => {
  await page.goto('/signin');
  await press(page, 'Sign in');
  await expect(page.getByText('Enter your email address.')).toBeVisible();
  await expect(field(page, 'Email')).toBeFocused();
  await expect(field(page, 'Email')).toHaveAttribute('aria-invalid', 'true');

  const { email } = newPerson();
  await signIn(page, { email, password: 'not the password' });
  await expect(page.getByRole('alert')).toHaveText("That email and password don't match.");
  await expect(field(page, 'Email')).toHaveValue(email);
  // The message goes away once the person starts to correct it.
  await field(page, 'Password').fill('another');
  await expect(page.getByRole('alert')).toHaveCount(0);

  await page.goto('/signup');
  await field(page, 'Password').fill('nine char');
  await field(page, 'Password').blur();
  await expect(page.getByRole('alert')).toHaveText('Use at least 10 characters.');
});

test('a password can be shown', async ({ page }) => {
  await page.goto('/signin');
  const password = page.getByLabel('Password', { exact: true });
  await expect(password).toHaveAttribute('type', 'password');
  await press(page, 'Show password');
  await expect(password).toHaveAttribute('type', 'text');
});

test('a forgotten password is replaced through the email', async ({ page }) => {
  const person = newPerson();
  await page.goto('/signup');
  await signUp(page, person);
  await page.goto(await linkInEmail(page.request, person.email, 'Verify'));

  await page.getByRole('link', { name: 'Forgot password?' }).click();
  await field(page, 'Email').fill(person.email);
  await press(page, 'Send link');
  await expect(page.getByText('If that address has an account')).toBeVisible();

  const link = await linkInEmail(page.request, person.email, 'Reset');
  const changed = { ...person, password: `e2e-${randomUUID()}` };
  await page.goto(link);
  await field(page, 'New password').fill(changed.password);
  await press(page, 'Change password');
  await expect(page.getByRole('status')).toContainText('Your password is changed.');
  await signIn(page, changed);
  await expect(page).toHaveURL('/docs');

  await page.goto(link);
  await field(page, 'New password').fill(person.password);
  await press(page, 'Change password');
  await expect(heading(page)).toHaveText("This link doesn't work any more");
});

test('goes to Google and back, and says so when the person cancels there', async ({ page }) => {
  let asked: URL | undefined;
  await page.route('https://accounts.google.com/**', (route) => {
    asked = new URL(route.request().url());
    const back = new URL(asked.searchParams.get('redirect_uri')!);
    back.searchParams.set('state', asked.searchParams.get('state')!);
    back.searchParams.set('error', 'access_denied');
    return route.fulfill({
      contentType: 'text/html',
      body: `<script>location.replace(${JSON.stringify(back.href)})</script>`,
    });
  });
  const path = `/doc/${randomUUID()}`;
  await page.goto(`/signup?next=${path}`);
  await press(page, 'Continue with Google');

  await expect(page.getByRole('status')).toHaveText('You cancelled signing in with Google.');
  expect(asked?.searchParams.get('client_id')).toBe('e2e');
  const address = new URL(page.url());
  expect(address.pathname).toBe('/signin');
  expect(address.searchParams.get('next')).toBe(path);
});
