# Staging

A hosted copy for trying things out, with **made-up data only**. All parts use free plans. Why it is built this way: [decision 0007](decisions/0007-visitor-address-and-staging.md).

| Part | Where | Set up by |
| --- | --- | --- |
| App | Vercel | `vercel.ts` |
| Server and worker | Render, Singapore | `render.yaml` |
| Job queue | Render Key Value | `render.yaml` |
| Database | Neon, Singapore | `pnpm --filter @inkframe/server db:create` |
| Email | Resend, over SMTP | By hand |

Both hosts deploy the `main` branch: Vercel at once, Render after CI passes.

## Set it up once

Keep every secret in `apps/server/.env.staging`, which git ignores. Never put one in a chat, an issue or a commit.

**1. The `main` branch.** Create it on GitHub, make it the default branch, and wait until CI passes.

**2. Neon.** Create a project with Postgres 18 in AWS Singapore. Its region can't be changed later. Copy the connection string into a new file `apps/server/.env.staging`:

```text
DATABASE_ADMIN_URL=postgresql://…
```

Then run this. It creates the database and its three roles, and adds every other secret to the same file:

```powershell
pnpm --filter @inkframe/server db:create
```

Don't create the roles in Neon's console: roles made there can bypass row-level security.

**3. Resend.** Create an account and an API key that may only send. Without a domain of your own, Resend delivers only to your own account's address, so only you can sign up.

**4. Vercel, first half.** Import the repository as a project. Add these variables for Production, then note the project's address. The first build may fail until step 6.

| Variable | Value |
| --- | --- |
| `ORIGIN_SECRET` | From `.env.staging` |
| `SERVER_URL` | From step 5, such as `https://inkframe-staging.onrender.com` |

**5. Render.** Choose New, then Blueprint, and this repository. Check that both services are on the free plan. Render asks for these values:

| Variable | Value |
| --- | --- |
| `APP_ORIGIN` | The Vercel address, such as `https://inkframe.vercel.app`, without a slash at the end |
| `DATABASE_URL`, `DATABASE_SYSTEM_URL`, `DATABASE_OWNER_URL` | From `.env.staging` |
| `AUTH_SECRET`, `ORIGIN_SECRET` | From `.env.staging` |
| `SMTP_URL` | `smtps://resend:YOUR_API_KEY@smtp.resend.com:2465`. Not port 465: free Render services can't reach it |
| `MAIL_FROM` | `Inkframe <onboarding@resend.dev>` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 7. Until then, only "Continue with Google" doesn't work |

**6. Vercel, second half.** Set `SERVER_URL` to the address Render shows, and deploy again.

**7. Google.** In [Google's console](https://console.cloud.google.com/auth/clients), open the project's "Web application" client and add these under "Authorized redirect URIs":

```text
http://localhost:4200/api/auth/callback/google
https://YOUR-APP.vercel.app/api/auth/callback/google
```

Put the client's id and secret in Render's Environment page, and in `apps/server/.env` for local use. While the project's audience is "Testing", only the test users listed there can sign in.

## Check it

The first visit after a quiet time takes about a minute, because the server has to wake up.

1. `<server>/v1/health` answers `{"status":"ok",…}`.
2. `<server>/v1/documents` answers 403 `invalid_origin`, because it was not asked through the app.
3. On `<app>/signup`: create an account, open the link in the email, sign in, make a document, type, and see "Saved". Reload: the text is still there.
4. Open the document in a second browser: both see each other's typing.
5. **The visitor's address.** In Neon's SQL editor, choose the `inkframe` database and run `select ip_address, created_at from session order by created_at desc limit 5`. It must show your own public address, not one of Vercel's or Render's. Sign in from a phone without Wi-Fi: the address must differ. If either is wrong, sign-in limits don't work.
