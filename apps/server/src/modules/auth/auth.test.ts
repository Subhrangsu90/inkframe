import { eq, inArray, like, sql } from 'drizzle-orm';
import express from 'express';
import { randomUUID } from 'node:crypto';
import type { Server } from 'node:http';
import type { AddressInfo } from 'node:net';
import type { Pool } from 'pg';
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { createApp } from '../../app';
import { noRequestLimits } from '../../common/middleware/limit.middleware';
import { createDb, type Db } from '../../common/config/db';
import type { Mail } from '../../common/config/email';
import { errorHandler } from '../../common/middleware/error.middleware';
import { output } from '../../common/utils/logger';
import { createUnusedCollab } from '../../test/collab';
import { serviceUrl } from '../../test/services';
import { createDocumentsService } from '../documents/documents.service';
import { createFoldersService } from '../folders/folders.service';
import { createImagesService } from '../images/images.service';
import { createAuthenticate } from './auth.middleware';
import { createAuth } from './auth.service';
import { account, session, user, verification } from './auth.tables';

const appUrl = serviceUrl('DATABASE_URL');
const systemUrl = serviceUrl('DATABASE_SYSTEM_URL');
const ownerUrl = serviceUrl('DATABASE_OWNER_URL');

const ORIGIN = 'http://localhost:4200';
const PASSWORD = 'correct horse battery';

describe.runIf(appUrl && systemUrl && ownerUrl)('sign-in', () => {
  const pools: Pool[] = [];
  const connect = (url: string): Db => {
    const { db, pool } = createDb(url, { max: 3 });
    pools.push(pool);
    return db;
  };
  const tableOwner = connect(ownerUrl ?? '');

  // Every address of this run ends the same, so the rows are easy to remove.
  const domain = `${randomUUID()}.test`;
  const newEmail = () => `${randomUUID()}@${domain}`;

  const outbox: Mail[] = [];
  let sendMail = async (mail: Mail) => void outbox.push(mail);
  const mailTo = (email: string) => outbox.filter((mail) => mail.to === email);
  const linkIn = (mail?: Mail) => new URL(/https?:\S+/.exec(mail?.text ?? '')![0]);

  const appDb = connect(appUrl ?? '');
  const auth = createAuth({
    config: {
      APP_ORIGIN: ORIGIN,
      AUTH_SECRET: 'a-secret-used-only-by-these-tests',
      GOOGLE_CLIENT_ID: 'google-id',
      GOOGLE_CLIENT_SECRET: 'google-secret',
    },
    db: appDb,
    sendMail: (mail) => sendMail(mail),
  });

  let server: Server;
  let base: string;
  beforeAll(async () => {
    const app = express();
    app.get('/me', createAuthenticate(auth), (req, res) => void res.json(req.user));
    const documents = createDocumentsService(appDb);
    app.use(
      createApp({
        appOrigin: ORIGIN,
        auth,
        documents,
        folders: createFoldersService(appDb),
        collab: createUnusedCollab(documents),
        images: createImagesService({ db: appDb, documents }),
        limits: noRequestLimits,
      }),
    );
    app.use(errorHandler);
    server = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    base = `http://127.0.0.1:${(server.address() as AddressInfo).port}`;
  });
  afterAll(async () => {
    await new Promise<void>((resolve) => server.close(() => resolve()));
    const mine = tableOwner
      .select({ id: user.id })
      .from(user)
      .where(like(user.email, `%@${domain}`));
    // Reset requests hold the user's id as their value, without a foreign key.
    await tableOwner.delete(verification).where(inArray(verification.value, mine));
    await tableOwner.delete(user).where(like(user.email, `%@${domain}`));
    await Promise.all(pools.map((pool) => pool.end()));
  });

  // The breached password service is replaced, so tests never call it.
  let breachService: () => Response;
  // Google's answer to a code. It is also replaced.
  let googleTokens: () => Response;
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    breachService = () => new Response('0000000000000000000000000000000000A:1');
    vi.stubGlobal('fetch', async (input: string | URL | Request, init?: RequestInit) => {
      const url = input instanceof Request ? input.url : String(input);
      if (url.startsWith('https://oauth2.googleapis.com/')) return googleTokens();
      return url.startsWith('https://api.pwnedpasswords.com/')
        ? breachService()
        : realFetch(input, init);
    });
    outbox.length = 0;
    sendMail = async (mail) => void outbox.push(mail);
  });
  afterEach(() => vi.unstubAllGlobals());

  const post = (path: string, body: object, headers: Record<string, string> = {}) =>
    fetch(`${base}/api/auth${path}`, {
      method: 'POST',
      headers: { 'content-type': 'application/json', origin: ORIGIN, ...headers },
      body: JSON.stringify(body),
    });
  const signUp = (email: string, password = PASSWORD) =>
    post('/sign-up/email', { name: 'Test', email, password });
  const signIn = (email: string, password = PASSWORD) =>
    post('/sign-in/email', { email, password });
  /** Follows an email link against the test server. */
  const open = (link: URL) =>
    fetch(`${base}${link.pathname}${link.search}`, { redirect: 'manual' });
  const cookieOf = (res: Response) =>
    res.headers
      .getSetCookie()
      .map((cookie) => cookie.split(';')[0])
      .join('; ');
  const me = (cookie: string) => fetch(`${base}/me`, { headers: { cookie } });
  /** An account that is verified and signed in. */
  const register = async () => {
    const email = newEmail();
    await signUp(email);
    await open(linkIn(mailTo(email)[0]));
    return { email, cookie: cookieOf(await signIn(email)) };
  };

  it('needs a verified email before it gives a session', async () => {
    const email = newEmail();
    const signedUp = await signUp(email);
    expect(signedUp.status).toBe(200);
    expect(signedUp.headers.getSetCookie()).toEqual([]);

    const early = await signIn(email);
    expect(early.status).toBe(403);
    expect(early.headers.getSetCookie()).toEqual([]);

    const link = linkIn(mailTo(email)[0]);
    expect(link.origin).toBe(ORIGIN);
    await open(link);

    const signedIn = await signIn(email);
    expect(signedIn.status).toBe(200);
    expect(await (await me(cookieOf(signedIn))).json()).toMatchObject({ email, name: 'Test' });
  });

  it('keeps the session in an HTTP-only, SameSite=Lax cookie and is never cached', async () => {
    const { email } = await register();
    const res = await signIn(email);
    const cookie = res.headers.getSetCookie().find((value) => value.includes('session_token'));
    expect(cookie).toMatch(/HttpOnly/i);
    expect(cookie).toMatch(/SameSite=Lax/i);
    expect(res.headers.get('cache-control')).toBe('no-store');
  });

  it('marks cookies Secure when the app is served over https', async () => {
    const { authCookies } = await createAuth({
      config: { APP_ORIGIN: 'https://nib0.test', AUTH_SECRET: 'x'.repeat(32) },
      db: tableOwner,
      sendMail,
    }).$context;
    expect(authCookies.sessionToken.attributes.secure).toBe(true);
  });

  // The limits on signing in use the same address.
  it("records the visitor's own address behind the app's host", async () => {
    const { email } = await register();
    const originSecret = 'o'.repeat(32);
    const documents = createDocumentsService(appDb);
    const collab = createUnusedCollab(documents);
    const app = createApp({
      appOrigin: ORIGIN,
      originSecret,
      auth,
      documents,
      folders: createFoldersService(appDb),
      collab,
      images: createImagesService({ db: appDb, documents }),
      limits: noRequestLimits,
    });
    const hosted = await new Promise<Server>((resolve) => {
      const s = app.listen(0, () => resolve(s));
    });
    const { port } = hosted.address() as AddressInfo;
    const signInFrom = (address: string, secret: string) =>
      fetch(`http://127.0.0.1:${port}/api/auth/sign-in/email`, {
        method: 'POST',
        headers: {
          'content-type': 'application/json',
          origin: ORIGIN,
          'x-origin-secret': secret,
          'x-forwarded-for': `${address}, 198.51.100.1`,
        },
        body: JSON.stringify({ email, password: PASSWORD }),
      });
    try {
      expect((await signInFrom('203.0.113.7', originSecret)).status).toBe(200);
      expect((await signInFrom('203.0.113.8', 'made up')).status).toBe(403);
      const sessions = await tableOwner
        .select({ address: session.ipAddress })
        .from(session)
        .innerJoin(user, eq(user.id, session.userId))
        .where(eq(user.email, email));
      const addresses = sessions.map((row) => row.address);
      expect(addresses).toContain('203.0.113.7');
      expect(addresses).not.toContain('203.0.113.8');
    } finally {
      hosted.close();
    }
  });

  it('signing out ends the session on the server', async () => {
    const { cookie } = await register();
    expect((await me(cookie)).status).toBe(200);
    await post('/sign-out', {}, { cookie });
    expect((await me(cookie)).status).toBe(401);
  });

  it('refuses requests without a session, or with a changed cookie', async () => {
    const none = await me('');
    expect(none.status).toBe(401);
    expect(await none.json()).toMatchObject({ code: 'unauthorized' });

    const { cookie } = await register();
    expect((await me(cookie.replace(/=./, '=~'))).status).toBe(401);
  });

  it('does not reveal at sign-up that an address has an account', async () => {
    const { email } = await register();
    outbox.length = 0;
    const fresh = await signUp(newEmail());
    const taken = await signUp(email, 'another long password');

    expect(taken.status).toBe(fresh.status);
    type Body = { user: { emailVerified: boolean } };
    const [a, b] = [(await fresh.json()) as Body, (await taken.json()) as Body];
    expect(Object.keys(b)).toEqual(Object.keys(a));
    expect(Object.keys(b.user).sort()).toEqual(Object.keys(a.user).sort());
    expect(b.user.emailVerified).toBe(false);

    // The person who owns the address is told, and their password still works.
    expect(mailTo(email).map((mail) => mail.subject)).toEqual(['You already have a nib0 account']);
    expect((await signIn(email, 'another long password')).status).toBe(401);
    expect((await signIn(email)).status).toBe(200);
  });

  it('answers a wrong password and an unknown address the same', async () => {
    const { email } = await register();
    const wrong = await signIn(email, 'not the password');
    const unknown = await signIn(newEmail());
    expect(wrong.status).toBe(401);
    expect(unknown.status).toBe(401);
    expect(await unknown.json()).toEqual(await wrong.json());
  });

  it('answers a reset the same with and without an account', async () => {
    const { email } = await register();
    outbox.length = 0;
    const stranger = newEmail();
    const known = await post('/request-password-reset', { email });
    const unknown = await post('/request-password-reset', { email: stranger });
    expect(unknown.status).toBe(known.status);
    expect(await unknown.json()).toEqual(await known.json());
    expect(mailTo(email)).toHaveLength(1);
    expect(mailTo(stranger)).toHaveLength(0);
  });

  it('a reset link works once, changes the password and ends every session', async () => {
    const { email, cookie } = await register();
    outbox.length = 0;
    await post('/request-password-reset', { email });
    const link = linkIn(mailTo(email)[0]);
    expect(`${link.origin}${link.pathname}`).toBe(`${ORIGIN}/reset`);
    const token = link.searchParams.get('token')!;

    const newPassword = 'a different long password';
    expect((await post('/reset-password', { token, newPassword })).status).toBe(200);
    expect((await me(cookie)).status).toBe(401);
    expect((await signIn(email)).status).toBe(401);
    expect((await signIn(email, newPassword)).status).toBe(200);
    expect((await post('/reset-password', { token, newPassword: PASSWORD })).status).toBe(400);
  });

  it('stores neither the password nor the reset token in a readable form', async () => {
    const { email } = await register();
    outbox.length = 0;
    await post('/request-password-reset', { email });
    const token = linkIn(mailTo(email)[0]).searchParams.get('token')!;

    const [row] = await tableOwner
      .select({ id: user.id, password: account.password })
      .from(user)
      .innerJoin(account, eq(account.userId, user.id))
      .where(eq(user.email, email));
    expect(row?.password).toBeTruthy();
    expect(row?.password).not.toContain(PASSWORD);

    const resets = await tableOwner
      .select()
      .from(verification)
      .where(eq(verification.value, row!.id));
    expect(resets).toHaveLength(1);
    expect(JSON.stringify(resets)).not.toContain(token);
  });

  it('refuses a password under 10 characters', async () => {
    expect((await signUp(newEmail(), 'nine char')).status).toBe(400);
    expect((await signUp(newEmail(), 'ten chars!')).status).toBe(200);
  });

  it('refuses a breached password', async () => {
    const hash = await crypto.subtle.digest('SHA-1', new TextEncoder().encode(PASSWORD));
    const suffix = Buffer.from(hash).toString('hex').toUpperCase().slice(5);
    breachService = () => new Response(`${suffix}:42`);
    const email = newEmail();
    const res = await signUp(email);
    expect(res.status).toBe(400);
    expect(await res.json()).toMatchObject({ code: 'PASSWORD_COMPROMISED' });
    expect(await tableOwner.select().from(user).where(eq(user.email, email))).toEqual([]);
  });

  it('while the breach service is down, new passwords fail but signing in works', async () => {
    const { email } = await register();
    breachService = () => new Response('', { status: 503 });
    expect((await signUp(newEmail())).status).toBe(500);
    expect((await signIn(email)).status).toBe(200);
  });

  it('refuses a request sent from another website', async () => {
    const { email, cookie } = await register();
    const evil = { origin: 'https://evil.test', cookie };
    expect((await post('/sign-out', {}, evil)).status).toBe(403);
    expect((await me(cookie)).status).toBe(200);
    const reset = { email, redirectTo: 'https://evil.test/steal' };
    expect((await post('/request-password-reset', reset)).status).toBe(403);
  });

  it('signs up even when the mail server is down, and logs no address', async () => {
    const log = vi.spyOn(output, 'write').mockImplementation(() => undefined);
    const email = newEmail();
    sendMail = async () => {
      throw Object.assign(new Error(`could not reach ${email}`), { code: 'ECONNREFUSED' });
    };
    expect((await signUp(email)).status).toBe(200);
    const text = log.mock.calls.join('');
    expect(text).toContain('email could not be sent');
    expect(text).toContain('ECONNREFUSED');
    expect(text).not.toContain(email);
    log.mockRestore();
  });

  describe('with Google', () => {
    const encode = (value: object) => Buffer.from(JSON.stringify(value)).toString('base64url');
    /** Google knows this person from now on, and sends their profile. */
    const googleIs = (profile: { sub: string; email: string; email_verified?: boolean }) => {
      const claims = { name: 'Asha', picture: 'https://google.test/a.png', email_verified: true };
      const idToken = `${encode({ alg: 'RS256' })}.${encode({ ...claims, ...profile })}.signature`;
      googleTokens = () =>
        Response.json({
          access_token: 'google-access-token',
          refresh_token: 'google-refresh-token',
          id_token: idToken,
          expires_in: 3600,
          scope: 'openid email profile',
          token_type: 'Bearer',
        });
    };
    const start = async () => {
      const res = await post('/sign-in/social', {
        provider: 'google',
        callbackURL: '/doc/1',
        errorCallbackURL: '/signin?google=1',
      });
      expect(res.status).toBe(200);
      const { url } = (await res.json()) as { url: string };
      return { google: new URL(url), cookie: cookieOf(res) };
    };
    const comeBack = (state: string, cookie: string, answer = 'code=a-code') =>
      fetch(`${base}/api/auth/callback/google?state=${state}&${answer}`, {
        headers: { cookie },
        redirect: 'manual',
      });
    const continueWithGoogle = async () => {
      const { google, cookie } = await start();
      return comeBack(google.searchParams.get('state')!, cookie);
    };
    const accountsOf = (email: string) =>
      tableOwner
        .select({ account, user })
        .from(account)
        .innerJoin(user, eq(user.id, account.userId))
        .where(eq(user.email, email));

    it('creates an account, then signs in to the same one, and keeps no Google token', async () => {
      const email = newEmail();
      googleIs({ sub: randomUUID(), email });
      const first = await continueWithGoogle();
      expect(first.status).toBe(302);
      expect(first.headers.get('location')).toBe('/doc/1');
      const person = await (await me(cookieOf(first))).json();
      expect(person).toMatchObject({ email, name: 'Asha' });

      const second = await continueWithGoogle();
      expect(await (await me(cookieOf(second))).json()).toEqual(person);
      const rows = await accountsOf(email);
      expect(rows).toHaveLength(1);
      expect(rows[0]!.user.image).toBeNull();
      expect(rows[0]!.account).toMatchObject({
        providerId: 'google',
        accessToken: null,
        refreshToken: null,
        idToken: null,
      });
    });

    it('asks Google only for the name and email, and to choose an account', async () => {
      const { google } = await start();
      expect(google.origin).toBe('https://accounts.google.com');
      expect(google.searchParams.get('scope')).toBe('email profile openid');
      expect(google.searchParams.get('prompt')).toBe('select_account');
      expect(google.searchParams.get('redirect_uri')).toBe(`${ORIGIN}/api/auth/callback/google`);
    });

    it('joins an account whose email is verified, and its password still works', async () => {
      const { email } = await register();
      googleIs({ sub: randomUUID(), email });
      const res = await continueWithGoogle();
      expect(await (await me(cookieOf(res))).json()).toMatchObject({ email, name: 'Test' });
      expect((await accountsOf(email)).map((row) => row.account.providerId).sort()).toEqual([
        'credential',
        'google',
      ]);
      expect((await signIn(email)).status).toBe(200);
    });

    it('does not join an account whose email is not verified', async () => {
      const email = newEmail();
      await signUp(email);
      googleIs({ sub: randomUUID(), email });
      const res = await continueWithGoogle();
      expect(res.headers.get('location')).toBe('/signin?google=1&error=account_not_linked');
      expect(cookieOf(res)).not.toContain('session_token');
      expect((await accountsOf(email)).map((row) => row.account.providerId)).toEqual([
        'credential',
      ]);
    });

    it('gives no session for an email Google has not verified', async () => {
      const { email } = await register();
      googleIs({ sub: randomUUID(), email, email_verified: false });
      const taken = await continueWithGoogle();
      expect(taken.headers.get('location')).toContain('error=account_not_linked');
      googleIs({ sub: randomUUID(), email: newEmail(), email_verified: false });
      const fresh = await continueWithGoogle();
      expect(fresh.headers.get('location')).toContain('error=email_not_verified');
      for (const res of [taken, fresh]) expect(cookieOf(res)).not.toContain('session_token');
    });

    it('refuses an answer that this browser did not ask for, or a second time', async () => {
      googleIs({ sub: randomUUID(), email: newEmail() });
      const { google, cookie } = await start();
      const state = google.searchParams.get('state')!;
      const elsewhere = await comeBack(state, '');
      expect(elsewhere.headers.get('location')).toContain('/signin?google=1&error=');
      expect(cookieOf(elsewhere)).not.toContain('session_token');

      expect(cookieOf(await comeBack(state, cookie))).toContain('session_token');
      const again = await comeBack(state, cookie);
      expect(again.headers.get('location')).toBe(`${ORIGIN}/signin?google=1&error=state_mismatch`);
    });

    it('goes back to the sign-in page when the person cancels', async () => {
      const { google, cookie } = await start();
      const res = await comeBack(google.searchParams.get('state')!, cookie, 'error=access_denied');
      expect(res.headers.get('location')).toBe('/signin?google=1&error=access_denied');
    });

    it('never leads to another website', async () => {
      const social = { provider: 'google', callbackURL: 'https://evil.test' };
      expect((await post('/sign-in/social', social)).status).toBe(403);
    });
  });

  it('gives inkframe_system no access to any sign-in table', async () => {
    const system = connect(systemUrl ?? '');
    for (const table of [user, session, account, verification]) {
      const error = await system.execute(sql`select 1 from ${table}`).catch((e) => e);
      expect(error?.cause?.code).toBe('42501');
    }
  });
});
