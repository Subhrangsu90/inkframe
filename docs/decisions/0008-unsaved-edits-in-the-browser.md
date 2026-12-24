# 0008. Unsaved edits in the browser

- **Date:** 2026-12-24
- **Status:** Accepted; to be built in Phase 2 (COL-04)
- **Changes:** decision D13 in the product plan, which allowed no browser storage

## Context

Typing goes on when the connection drops, but the edits exist only in the tab's memory. If the tab closes or the browser crashes before they are saved, they are lost. The plan listed this as a high risk that D13 kept it from solving.

## Decision

The browser may keep edits the server hasn't confirmed, in IndexedDB, until it confirms them. Nothing else about the user is stored. The rules are in section 4.4 of the plan.

It is written for Inkframe, on top of the confirmations that already decide when "Saved" appears. The server doesn't change: an edit that comes back is an ordinary Yjs update, which has no effect if it was stored already.

## Considered

- **`y-indexeddb`** keeps the whole document. Copies would stay after access is removed, and an old copy could merge into a document whose schema was upgraded since.
- **Opening documents offline** needs whole copies, a service worker that serves them, and rules for signing in offline. Not before launch.
- **Peer-to-peer (`y-webrtc`)** bypasses the server, so it can't enforce roles or cut off someone who was removed. People would also see each other's IP addresses, and edits would still have to reach the server to be saved.

## Consequences

- "The browser stores nothing about you" is no longer true and must not be claimed.
- After a crash on a shared computer, unsaved edits stay on its disk until the person returns or they expire. The Data Safety Plan has to say so.
- The storage can be cleared by the browser at any time, so it is a safety net and never a reason to show "Saved".
- Until it is built, the browser stores nothing, and the current tests check that.
