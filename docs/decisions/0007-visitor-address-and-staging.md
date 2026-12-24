# 0007: The visitor's address, and a free staging

**Date:** 2026-12-24
**Status:** Accepted for staging; check again before production

## The visitor's address

Limits on signing in count attempts for each address. The browser reaches the server through Vercel and then Render. Both add to `X-Forwarded-For`, and anyone who calls Render directly can write anything in it.

- Vercel replaces `X-Forwarded-For` with the visitor's address and adds a secret header (`ORIGIN_SECRET`) to every request it passes on.
- The server refuses requests under `/api` and `/v1` without that secret. For the others, the first address in `X-Forwarded-For` is the visitor's.
- `/v1/health` needs no secret, as Render asks for it. The live connection goes straight to Render and needs a single-use token.
- Production doesn't start without the secret.

Render doesn't document what it does with `X-Forwarded-For`. `docs/staging.md` has a check for it, to be done on every new host.

## A free staging

Staging runs on free plans, for one tester with made-up data. It differs from production:

| Part | Staging | Production |
| --- | --- | --- |
| Worker | Beside the web process | A service of its own |
| Migrations | When the service starts | Before each deploy |
| Job queue | In memory; a restart loses jobs, and the worker finds unmerged edits again | On disk |
| When nobody visits | The server sleeps after 15 minutes and takes about a minute to wake | Always on |

The worker looks into the database every minute. Always on, that would probably use up Neon's free hours before the month ends. Sleeping with the web process avoids it.

Move staging to the production setup before the closed beta at the latest, so that deploys are tested as they will really happen.
