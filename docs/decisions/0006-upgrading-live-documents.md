# 0006. Upgrading live documents

- **Date:** 2026-12-24
- **Status:** Accepted

## Context

The plan (section 4.3) refuses tabs that are older than a document, and disconnects older tabs before an upgrade. It does not say when a document is upgraded or how a change reaches its Yjs state. Migrations changed only JSON. If each browser upgraded its own copy, both changes would survive the merge and content would be doubled.

## Decision

- Each tab sends the schema version it knows when it asks for a collaboration token. Older than the document: refused with `client_outdated`, and the app asks for a reload. Newer than the server: told to try again later.
- A document is upgraded when the first newer tab opens it, not in bulk after a deploy. Until then, older tabs go on working.
- Only the server upgrades, in one transaction under the lock the merge job uses. It stores the change as one more Yjs update and raises `documents.schema_version`.
- Older tabs are paused first and get one second to send their last edits. Then they are disconnected.
- Every migration has two parts: `migrate` for JSON, and `migrateYDoc` for the live document. `migrateYDoc` is `null` when old content is already valid, as with a new kind of block.

## Consequences

- An older tab that was offline during the upgrade can't save its edits. It shows them and asks the person to copy them before reloading. "Download a copy" in Phase 2 improves this.
- The first migration that changes existing content needs two things that don't exist yet: a version saved before it (the plan's risk list, Phase 2), and a test that `migrate` and `migrateYDoc` give the same result.
- Disconnecting works within one server process. When a second live instance is added, the Redis extension (decision D16 in the plan) must pass it on.
