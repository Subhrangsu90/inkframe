# 0004. BullMQ on Valkey for background jobs; Drizzle ORM for the database

- **Date:** 2026-12-23
- **Status:** Accepted. Replaces the plan's earlier choice of pg-boss.

## Context

The worker runs merges, search indexing, versions, DOCX and PDF conversion, email and clean-up jobs. The plan first used pg-boss, a queue inside Postgres, so a job could be added in the same transaction as the edits it follows. It also planned to add Redis anyway before launch, for the Hocuspocus Redis extension that a second live instance needs.

## Decision

- Background jobs use **BullMQ** on **Valkey 9** from the start, connected with `ioredis`. `ioredis` is also what the Hocuspocus Redis extension uses, so one Valkey and one client serve both.
- Tables and migrations use **Drizzle ORM** with `node-postgres`, `casing: 'snake_case'`, and `drizzle-kit` for SQL migrations, which run as `inkframe_owner`.

## Consequences

- A job can no longer be added in the same transaction as the edits. The merge job is queued after the commit. If that fails, a sweep every minute queues a merge for any document with rows waiting in `document_updates`. Edits are never at risk, because they are in Postgres before "Saved" is shown.
- Valkey runs with disk persistence (`appendonly yes`) and `maxmemory-policy noeviction` in every environment, as BullMQ requires. Production uses Render Key Value in Singapore on a plan with persistence.
- Jobs carry only ids and storage keys, never document content, so Valkey never holds user text.
- One more service to run, back up and monitor from day one, in exchange for one queue system instead of two.
