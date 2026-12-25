# 0011: Content an editor doesn't know

**Date:** 2026-12-25

## Decision

- If a document has content this version of the editor doesn't know, the whole editor stops: it shows no more changes and takes none. The document itself is not touched. The app asks the person to reload.
- `/collab` checks this before y-prosemirror reads the document, and again before it reads each change from someone else.
- Bold, italic, underline, strikethrough and inline code can all be combined, code included.

## Why

- The plan had one read-only "unsupported block" in an otherwise editable document. y-prosemirror can't do that safely: it deletes a block it doesn't know, deletes a whole run of text because of one unknown format, and drops unknown attributes at the next edit. These deletions reach everyone.
- This is the last of three guards. The server already refuses a tab older than the document, so people should almost never see it.
- Editors often forbid other formats inside code. With two people editing, one can add bold while the other adds code. The merged text has both, and a rule against that would make the document invalid, so the server would hold it back.

## Consequences

- New content always needs a new `SCHEMA_VERSION`, also when old documents stay valid. Version 2 adds the five formats and changes nothing in existing documents.
- On staging, Vercel deploys before Render. After a version change, documents can't be opened there until Render has deployed too.
- An older app can't show a newer document, not even read-only. If that is needed, the server's JSON copy can be shown instead.
