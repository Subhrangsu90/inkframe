# 0023. Branches, staging and production

- **Date:** 2026-12-26
- **Status:** Accepted

## Context

All work went to `main`, which staging deployed. CI ran only there, so it found a bug in Safari's engine after the change was already on `main`. There was also no place for a version that real users can trust.

## Decision

| Branch | Runs on | For |
| --- | --- | --- |
| A step, such as `feat/versions` | The developer's computer | Building. Short, and deleted after merging |
| `development` | Staging | Testing |
| `main` | Production, once it exists | Users |

- A step branch starts from `development` and goes back by pull request. CI must pass first, in all three browsers.
- A release is a pull request from `development` to `main`. It is merged with a merge commit, not squashed. Otherwise the two branches would no longer share their history.
- An urgent fix for production starts from `main`, and goes to `development` too.
- There is no branch for testing. Testing needs a place to run, which is staging, and a third branch would only be one more thing to keep in step.

## Consequences

- Staging deploys at once after a merge, without waiting for CI again. Vercel and Render are then a few minutes apart, not more than 20.
- The test that stays offline for 10 minutes runs after the merge, not on pull requests. If it fails, that is fixed before the next release.
- Production needs hosting of its own: a database, storage, keys, a server that doesn't sleep, and `nib0.com`. It is set up before the closed beta, because it costs money and has no users yet.
- The first release to `main` comes after the Alpha (Phase 3). Until then `main` stays at the end of Phase 1, and all work is on `development`.
- `vercel.ts` and `render.yaml` describe staging only. Production gets its own settings then.
