# Staging

A hosted copy for trying things out, with **made-up data only**. All parts use free plans. Why it is built this way: [decision 0007](decisions/0007-visitor-address-and-staging.md).

| Part | Where | Set up by |
| --- | --- | --- |
| App | Vercel | `vercel.ts` |
| Server and worker | Render, Singapore | `render.yaml` |
| Job queue | Render Key Value | `render.yaml` |
| Database | Neon, Singapore | `pnpm --filter @nib0/server db:create` |
| Email | Resend, over SMTP | By hand |
| Files, such as images | Amazon S3, Mumbai | By hand |

Both hosts deploy the `development` branch as soon as something is merged into it. Render takes a few minutes longer. When the document format changed, documents don't open in between.

`main` is for production, which doesn't exist yet ([decision 0023](decisions/0023-branches.md)). Render reads `render.yaml` itself from `main`, which stays as it is until the Alpha. Until then:

- The service's branch was changed to `development` by hand, in its settings.
- Enter anything new in `render.yaml`, such as a setting, in Render by hand too.
- **Don't use "Manual sync" of the Blueprint.** It would bring back what `main` says.

## Set it up once

Keep every secret in `apps/server/.env.staging`, which git ignores. Never put one in a chat, an issue or a commit.

**1. The branches.** Create `main` and `development` on GitHub, and wait until CI passes. Then add the rules from "Protect the branches" below.

**2. Neon.** Create a project with Postgres 18 in AWS Singapore. Its region can't be changed later. Copy the connection string into a new file `apps/server/.env.staging`:

```text
DATABASE_ADMIN_URL=postgresql://…
```

Then run this. It creates the database and its three roles, and adds every other secret to the same file:

```powershell
pnpm --filter @nib0/server db:create
```

Don't create the roles in Neon's console: roles made there can bypass row-level security.

**3. Resend.** Create an account and an API key that may only send. Without a domain of your own, Resend delivers only to your own account's address, so only you can sign up.

**4. Vercel, first half.** Import the repository as a project. Under Settings, Environments, Production, set the branch to `development`: Vercel gives only its "Production" the fixed address, also when it is our staging. Add these variables for Production, then note the project's address. The first build may fail until step 6.

| Variable | Value |
| --- | --- |
| `ORIGIN_SECRET` | From `.env.staging` |
| `SERVER_URL` | From step 5, such as `https://inkframe-staging.onrender.com` |
| `STORAGE_URL` | From step 8, the same as on Render. The app may then send files there |

**5. Render.** Choose New, then Blueprint, and this repository. Check that both services are on the free plan. Render asks for these values:

| Variable | Value |
| --- | --- |
| `APP_ORIGIN` | The Vercel address, such as `https://inkframe.vercel.app`, without a slash at the end |
| `DATABASE_URL`, `DATABASE_SYSTEM_URL`, `DATABASE_OWNER_URL` | From `.env.staging` |
| `AUTH_SECRET`, `ORIGIN_SECRET` | From `.env.staging` |
| `SMTP_URL` | `smtps://resend:YOUR_API_KEY@smtp.resend.com:2465`. Not port 465: free Render services can't reach it |
| `MAIL_FROM` | `nib0 <onboarding@resend.dev>` |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | From step 7. Until then, only "Continue with Google" doesn't work |
| `STORAGE_URL`, `STORAGE_ACCESS_KEY_ID`, `STORAGE_SECRET_ACCESS_KEY` | From step 8. Until then, only images don't work |

**6. Vercel, second half.** Set `SERVER_URL` to the address Render shows, and deploy again.

**7. Google.** In [Google's console](https://console.cloud.google.com/auth/clients), open the project's "Web application" client and add these under "Authorized redirect URIs":

```text
http://localhost:4200/api/auth/callback/google
https://YOUR-APP.vercel.app/api/auth/callback/google
```

Put the client's id and secret in Render's Environment page, and in `apps/server/.env` for local use. While the project's audience is "Testing", only the test users listed there can sign in.

**8. Amazon S3.** This is not set up yet. It must be there before images reach staging. Any storage that speaks the S3 API works too, with its own address and region.

- Create a bucket in Mumbai (`ap-south-1`), the only region the AWS account can use without a paid plan. A bucket elsewhere works too, but then change `STORAGE_REGION` in `render.yaml`. Leave "Block all public access" on.
- Under the bucket's Permissions, add this CORS rule, with the Vercel address:

  ```json
  [
    {
      "AllowedOrigins": ["https://YOUR-APP.vercel.app"],
      "AllowedMethods": ["PUT"],
      "AllowedHeaders": ["*"]
    }
  ]
  ```

- Create an IAM user without console access, whose only policy allows `s3:GetObject`, `s3:PutObject` and `s3:DeleteObject` on `arn:aws:s3:::YOUR-BUCKET/*`, and `s3:ListBucket` on `arn:aws:s3:::YOUR-BUCKET`. Without the last one, a missing file looks like a refused one.
- `STORAGE_URL` is `https://YOUR-BUCKET.s3.ap-south-1.amazonaws.com`. Set it on Render and on Vercel, and the user's access key only on Render. Then deploy both again.
- AWS's free plan ends after six months, or earlier when its credits are used up. Upgrade the account before that, or images on staging stop working.

## Protect the branches

On GitHub, under Settings, Rules, Rulesets, one active branch ruleset for `main` and `development`:

- Restrict deletions, and block force pushes.
- Require a pull request before merging, with 0 approvals. For one developer, CI is the reviewer. Allow only "Merge", so that a release can't be squashed by accident.
- Require status checks to pass: `Format, lint, types, tests, build` and `End-to-end (Chrome, Firefox, WebKit)`.
- Leave "Require branches to be up to date" off. Each release adds a merge commit to `main` that `development` doesn't have, so the next release would be refused.

Under Settings, General, turn on "Automatically delete head branches". It removes step branches after merging. The ruleset keeps `development`.

## Check it

The first visit after a quiet time takes about a minute, because the server has to wake up.

1. `<server>/v1/health` answers `{"status":"ok",…}`.
2. `<server>/v1/documents` answers 403 `invalid_origin`, because it was not asked through the app.
3. On `<app>/signup`: create an account, open the link in the email, sign in, make a document, type, and see "Saved". Reload: the text is still there.
4. Open the document in a second browser: both see each other's typing.
5. **The visitor's address.** In Neon's SQL editor, choose the `inkframe` database and run `select ip_address, created_at from session order by created_at desc limit 5`. It must show your own public address, not one of Vercel's or Render's. Sign in from a phone without Wi-Fi: the address must differ. If either is wrong, sign-in limits don't work.
6. Add an image to a document, reload, and see it again. In the browser's network tools, `/v1/images/…/file` answers 302 with an address of the bucket.

## Later: connect nib0.com

`nib0.com` is registered at BigRock until 25 December 2027. It is not connected to anything yet, on purpose. Do this before anyone else needs to sign up by email, and at the latest before the closed beta. Do all of it at once: sign-in works only at the address in `APP_ORIGIN`.

1. **Vercel.** Add `nib0.com` and `www.nib0.com` under the project's Domains, with `www` redirecting to `nib0.com`. Enter the DNS records Vercel shows in BigRock, under DNS Records.
2. **Google.** Add `https://nib0.com/api/auth/callback/google` to the client's redirect URIs. Keep the old ones until everything works.
3. **Resend.** Add `nib0.com` as a domain and enter the DNS records it shows in BigRock. Wait until it is verified.
4. **Amazon S3.** Add `https://nib0.com` to the bucket's CORS rule.
5. **Render.** Set `APP_ORIGIN` to `https://nib0.com` and `MAIL_FROM` to `nib0 <hello@nib0.com>`.
6. Go through "Check it" again at the new address, and sign up with an address that isn't the Resend account's.

`SERVER_URL` can stay Render's address. Moving the server to `api.nib0.com` is a separate, later step.
