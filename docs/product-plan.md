# nib0 Product Plan

| | |
| --- | --- |
| **Product** | nib0: a document editor to use in place of Google Docs and Word for the web. Opens and saves `.docx`, supports live collaboration, and stores everything on its own server. |
| **Deliverables** | The web app, the backend server, and the embeddable Angular library `@nib0-ui/editor` |
| **Stack** | Angular 22, ProseMirror, Yjs · Node.js 24, Express 5, Hocuspocus 4, Better Auth, Zod, Drizzle ORM, BullMQ · Postgres 18, Valkey 9, Amazon S3 |
| **Plan version** | 1.7: edits that are not saved yet may be kept in the browser (D13, COL-04). 1.6: text colour swatches; Word-style indents and alignment shortcuts; version thinning; page breaks across browsers. 1.5: review fixes (fonts, merge safety, database roles, security review timing, access errors, Word comments and tracked changes, view-only public links, Yjs entry point) |
| **Last updated** | 2026-12-24 |
| **Status** | Phase 0 in progress. See [progress.md](progress.md). |
| **Team** | One developer |
| **Companion plans to write** | Release Plan and Data Safety Plan, during Phase 2, before any tester stores documents |

## Contents

1. [Summary](#1-summary)
2. [Product](#2-product)
3. [Principles](#3-principles)
4. [Architecture](#4-architecture)
5. [Feature catalog](#5-feature-catalog)
6. [Roadmap](#6-roadmap)
7. [Design and UX standards](#7-design-and-ux-standards)
8. [Editor library](#8-editor-library-nib0-uieditor)
9. [Quality and security](#9-quality-and-security)
10. [Success metrics](#10-success-metrics)
11. [Decisions](#11-decisions)
12. [Risks](#12-risks)

Appendices: [A. Shortcuts](#appendix-a-keyboard-shortcuts) · [B. Extensions](#appendix-b-built-in-extensions) · [C. Tests to write first](#appendix-c-tests-to-write-first) · [D. References](#appendix-d-references)

---

## 1. Summary

nib0 is a document editor for the browser that people can use in place of Google Docs or Word for the web. It is built from scratch on ProseMirror, with its own backend server, by one developer.

| Area | What nib0 does |
| --- | --- |
| Editing | Formatted pages with styles, tables, images, code, callouts and checklists |
| Word files | Opens and saves `.docx`, tested against real files |
| Pages | Real paper sizes, rulers, headers and footers; the screen matches the printout |
| Collaboration | Live editing, comments, suggestions, roles |
| Files | Folders, search, starred, shared with me, version history, trash |
| Storage | Every document, image, version and setting is stored on the nib0 server; the browser keeps no copy |
| Privacy | No tracking; the owner decides who can open each document |
| Two ways to write | A classic page, or draggable blocks, on the same document |
| Library | The editor is also an Angular package for other teams |

**The three decisions that matter most**

1. **The server is the only place data is stored.** The browser holds an open document in memory while someone edits it. The only thing it keeps on disk is edits that are not saved yet, and only until they are.
2. **Yjs is the document format on the server.** Saving and live collaboration use the same engine, and the document model is one package shared by the editor, the server and the DOCX converter.
3. **DOCX has a stated fidelity level per feature.** Users are told what was simplified, and the original file is always kept.

**Biggest risk:** scope for one person. The full plan up to public launch is roughly 55–125 full-time weeks ([section 6.1](#61-working-alone)). Section 6.1 defines a smaller first release that keeps the main promise: open a Word file, edit it together, send it back.

---

## 2. Product

### 2.1 Positioning

> For people and small teams who write documents every day, **nib0** is a document editor that opens Word files, supports live collaboration and prints exactly what you see. It adds Markdown, code blocks and a block-style way of writing to the same document, and it never tracks what you write.

### 2.2 Target users

| Segment | Job to be done | What wins them |
| --- | --- | --- |
| **Everyday document writers** (primary): students, freelancers, office staff | "Open the Word file I was sent, edit it, send it back." | DOCX in and out, real pages, familiar toolbar |
| **Small teams** | "Write and review a document together." | Live editing, comments, suggestions, simple sharing |
| **Privacy-minded writers** | "Write online without being tracked or profiled." | No analytics or ads, clear sharing, full export and deletion |
| **Technical writers** | "Write specs with code and tables, export Markdown." | Code blocks, callouts, Markdown both ways |
| **Angular teams** (library) | "Add a native Angular editor we can extend." | Signals, standalone components, extension API |

### 2.3 Unique selling points

| # | Claim | True only when |
| --- | --- | --- |
| **U1** | **Works with Word files.** Open, edit and save `.docx`. | The DOCX gate in Phase 5 passes |
| **U2** | **What you see is what prints.** Real pages, rulers, headers, footers. | Page and print checks pass in Chrome, Firefox and Safari |
| **U3** | **Write together, on any device.** Every change is saved and shared live. | Phase 3 convergence tests pass |
| **U4** | **No tracking, clear control.** You see who can open each document, and you can export or delete everything. | No third-party requests (checked in CI); account deletion removes every row and file |
| **U5** | **Markdown in and out, developer-grade blocks.** | Round-trip tests pass |
| **U6** | **The same editor as an Angular library.** | Library 1.0 is published with docs |
| **U7** | **Your way of writing.** A classic page, or draggable blocks, on the same document. | Block mode ships (Phase 8) |

Lead with U1 + U2 + U3. U4 is why someone picks nib0 over the big two.

### 2.4 Competition

| Category | Strong at | nib0's angle |
| --- | --- | --- |
| Google Docs, Word for the web | Ecosystem, mature features, trust | No tracking, Markdown and code built in, page and block writing on one document |
| Notion-style tools | Blocks, databases | Real pages, printing and Word files; blocks without databases |
| Markdown editors | Portability | Formatted pages, no syntax |
| Editor libraries (Tiptap, CKEditor, TinyMCE, Quill) | Framework coverage, plugins | Native Angular with the full UI included |

Check any claim about a named competitor against its current product pages before using it in marketing.

### 2.5 Messaging

| Element | Copy |
| --- | --- |
| Tagline | **Start from zero. Write together.** |
| Hero | Documents that open Word files, print as they look and let you write together. |
| Pillar 1 | **Bring your Word files.** Open a .docx, edit it and send it back. |
| Pillar 2 | **Real pages.** The page on screen is the page that prints. |
| Pillar 3 | **Write together.** Edit live, comment and suggest, and pick up on any device. |
| Developer line | The editor behind nib0 is an Angular library. Drop it into your app. |

### 2.6 Claims to avoid

| Never say | Say instead |
| --- | --- |
| "100% Word compatible", "perfect formatting" | "Opens and saves Word files", with a public list of what is supported |
| "End-to-end encrypted", "we can't read your documents" | "Encrypted in transit and at rest. Only you and people you share with can open your documents in the app." |
| "Works offline" (without a condition), "stays on your device", "no account needed" | "Keep typing if your connection drops." Once COL-04 ships, also: "If the tab closes before your changes are saved, nib0 tries to bring them back the next time you open the document in the same browser." Never promise that they can't be lost. |
| "Zero network requests" | "No tracking and no third-party requests." |
| "Notion mode" | "Block mode" |
| "Any font" | "Nine fonts for your text, including the common Word fonts" |
| Any feature not yet released | Nothing. A claim ships in the same release as its feature. |

### 2.7 Out of scope

- Spreadsheets, slides, and general file storage. Folders hold documents only.
- Databases with table, board or calendar views; formulas; relations; synced blocks.
- Legacy `.doc` files, macros (VBA), mail merge, SmartArt editing, embedded OLE objects.
- Editing a file in place on OneDrive or Google Drive. Users import and download instead.

---

## 3. Principles

1. **The server is the single source of truth.** Documents, images, versions, comments and settings are stored there.
2. **The browser stores only what isn't saved yet.** Edits the server hasn't confirmed are kept in IndexedDB and deleted once they are saved (4.4). Never a whole document, a title or an image, and nothing in localStorage or the service worker cache.
3. **"Saved" means stored.** The app says "Saved" only after the server confirms the edit is in the database.
4. **One document engine.** Saving, live editing and undo all go through the same Yjs document.
5. **The server decides access.** The client only hides buttons. Rules are enforced in the server and again in the database.
6. **Untrusted by default.** Pasted HTML, DOCX files, share links and Yjs updates are all validated.
7. **Never lose content quietly.** If something can't be saved, converted or merged, say so at once and offer a way to keep it.
8. **Library first.** Editor features live in the library. The app adds pages, storage and accounts.
9. **Keyboard complete.** Everything the mouse does, the keyboard does.
10. **Replaceable providers.** Hosting, database, file storage, email, payment and AI sit behind interfaces we own.

---

## 4. Architecture

### 4.1 Overview

```mermaid
flowchart LR
  subgraph Browser["Browser · Angular 22"]
    direction TB
    App["App<br/>library, sharing, settings, account"]
    subgraph Lib["@nib0-ui/editor"]
      direction TB
      PM["ProseMirror view + UI"]
      Y["Yjs document<br/>in memory"]
      PM <-->|binding| Y
    end
  end
  subgraph Server["Server · Node.js, one codebase"]
    direction TB
    Web["web process<br/>REST /v1 · Better Auth /api/auth<br/>Collaboration /collab (Hocuspocus)"]
    Worker["worker process<br/>DOCX · PDF · email · purge"]
  end
  PG[("Postgres<br/>all data")]
  VK[("Valkey<br/>job queue")]
  S3[("S3<br/>images, originals")]
  App <-->|HTTPS| Web
  Y <-->|WebSocket| Web
  Browser -.->|presigned upload and download| S3
  Web --> PG
  Web -->|adds jobs| VK
  Web --> S3
  VK -->|jobs| Worker
  Worker --> PG
  Worker --> S3
```

The server is a **modular monolith**: one codebase, two processes. `web` answers requests and holds live documents. `worker` runs slow or risky jobs, so a bad Word file can't take down live editing.

### 4.2 Repository

One new repository named `inkframe`, using pnpm workspaces. The app and server share it because the server must check documents against the same schema the editor uses.

**Top level**

```text
inkframe/
├── apps/
│   ├── web/                    Angular app
│   ├── server/                 Node.js server
│   └── e2e/                    Playwright tests across web and server
├── packages/
│   ├── model/                  @nib0-ui/model      schema, migrations, validation
│   ├── convert/                @nib0-ui/convert    Markdown, HTML, JSON
│   ├── docx/                   @nib0/docx          DOCX reader and writer (private)
│   ├── contracts/              @nib0/contracts     Zod API schemas (private)
│   └── editor/                 @nib0-ui/editor     Angular editor library
├── tooling/
│   ├── eslint/                 shared rules, including the import rules
│   ├── icons/                  icon subset builder
│   └── fixtures/               test documents: docx, clipboard HTML, JSON
├── infra/
│   ├── compose.yaml            Postgres, Valkey, RustFS (S3), Mailpit
│   └── postgres/init.sql       databases and roles
├── docs/                       this plan, release plan, data safety plan, decisions/
├── .github/workflows/          ci.yml, release-library.yml
├── angular.json                projects: web, editor
├── pnpm-workspace.yaml
├── tsconfig.base.json          strict mode for everything
└── package.json                root scripts
```

**`packages/model`** (no Angular, no browser APIs)

```text
src/
├── schema/nodes/               one file per node: paragraph.ts, table.ts, ...
├── schema/marks/               one file per mark: bold.ts, highlight.ts, ...
├── schema/index.ts             builds the schema
├── settings/                   page setup, styles, their defaults and checks
├── ydoc/                       names of the Yjs parts, create, to and from JSON;
│                               its own entry point, @nib0-ui/model/ydoc, so
│                               only code that imports it pulls in Yjs
├── migrations/                 v2.ts, v3.ts, ... each with a fixture
├── validate/                   document, size and depth checks
└── sanitize/                   colors, lengths, links
```

**`packages/editor`** (each folder marked * is a library entry point)

```text
core/ *                         editor service, extension manager, hooks
├── extensions/<name>/          extension, commands, plugin, node view, tests
└── pagination/                 page rules (pure), measuring, spacers
toolbar/ *                      toolbar, floating menu, slash menu, table tools
ui/ *                           ruler, page setup dialog, find panel, status bar
collab/ *                       Yjs binding, cursors, undo, provider interface
styles/ *                       tokens and document styles
src/ *                          <nib-editor>
```

**`apps/web`**

```text
src/app/
├── core/                       API client, session, storage, errors, feature flags
│   ├── documents/              open a document: connection, save status, recovery
│   └── pwa/                    install, updates, "You're offline" page
├── shared/                     buttons, dialogs, toasts, icons, pipes
├── layout/                     app shell, sidebar, top bar
└── features/                   one lazy-loaded folder per area
    ├── library/                documents, folders, search, trash
    ├── editor/                 editor page, versions, comments, share dialog
    ├── reader/                 public links
    ├── account/                sign in, sign up, reset, invitations
    ├── settings/
    └── marketing/              landing, pricing, help, legal
```

A feature folder holds `pages/`, `components/`, `data/` (services and state) and `<feature>.routes.ts`. Features don't import each other; shared code moves to `core/` or `shared/`.

**`apps/server`**

```text
src/
├── web.ts                      entry: REST, auth, collaboration
├── worker.ts                   entry: background jobs
├── app.ts                      middleware, routes, error handler
├── common/
│   ├── config/                 environment variables checked with Zod at start,
│   │                           database, transactions with user, queue, storage, email
│   ├── dto/                    base class for request DTOs
│   ├── middleware/             validation, errors, rate limits
│   └── utils/                  ApiError, ApiResponse, logging
├── modules/<name>/             <name>.routes.ts, .controller.ts, .service.ts,
│                               .repository.ts, .tables.ts, .jobs.ts, dto/, tests
└── access/can.ts               the one access function
drizzle/                        SQL migrations
```

**Import rules, enforced by lint in CI**

| May import → | model | convert | docx | contracts | editor |
| --- | --- | --- | --- | --- | --- |
| `convert` | ✓ | | | | |
| `docx` | ✓ | | | | |
| `editor` | ✓ | ✓ | | | |
| `apps/web` | ✓ | ✓ | | ✓ | ✓ |
| `apps/server` | ✓ | ✓ | ✓ | ✓ | |

`model` and `contracts` import no other package. No package imports an app. Server modules call each other's services, never each other's tables.

`model` and `convert` use the public `@nib0-ui` scope because the published editor depends on them. All three are released together with the same version.

**Root scripts**

| Script | Does |
| --- | --- |
| `pnpm dev` | Starts Docker services, server, worker and app |
| `pnpm check` | Format, lint, types and unit tests; the same as CI |
| `pnpm test:e2e` | Playwright |
| `pnpm db:migrate` | Applies migrations |
| `pnpm build` | Builds packages, then apps |

**Working rules:** `main` and `development` are always deployable. Each step gets a short branch from `development` and goes back by pull request, after CI passes. Staging deploys `development`. A release is a pull request from `development` to `main` ([decision 0023](decisions/0023-branches.md)). Record lasting technical decisions as one-page files in `docs/decisions/`. Don't add a monorepo build tool until `pnpm check` takes longer than about five minutes.

### 4.3 Document model

Each document is one Yjs document with these parts:

| Part | Yjs type | Holds |
| --- | --- | --- |
| `body` | `XmlFragment` | The text and blocks, bound to ProseMirror |
| `settings` | `Map` | Title, page setup, document font, writing mode, icon, cover |
| `styles` | `Map` | Named styles (Normal, Title, Heading 1–6, custom) |
| `headers`, `footers` | `XmlFragment` | Formatted headers and footers |
| `footnotes` | `Map` of fragments | Footnote content by id |

**Why page setup is not on the ProseMirror `doc` node:** the Yjs binding does not sync attributes of the root node. Page setup lives in `settings` instead, and the undo manager covers `settings` too, so a page setup change is still one undo step. JSON, HTML and backups still write it as `doc.attrs.page`.

**Page setup shape:** layout (`pages` or `pageless`), paper, orientation, margins in millimeters, side margins as a share of the canvas for Pageless (0–0.4), page color by name, print color on or off, header, footer, page numbers, first-page option, font.

**Schema versions**

- `model` holds one `SCHEMA_VERSION`, starting at 1.
- Every schema change bumps the version and adds a migration with a fixture test. How a live document is upgraded is in `docs/decisions/0006-upgrading-live-documents.md`.
- **Mixed versions are the main data-loss danger.** An old app that joins a newer document can delete blocks it doesn't know. Three guards prevent this:
  1. The client sends its schema version when connecting. The server refuses a client older than the document and asks it to reload.
  2. When a document is upgraded, the server disconnects older clients first.
  3. An editor that meets content it doesn't know stops before it can delete it, and the app asks for a reload. Why the whole document and not one block: `docs/decisions/0011-unknown-content.md`.

### 4.4 Storage, saving and collaboration

**Where data lives**

| Data | Stored in |
| --- | --- |
| Documents, versions, comments, folders, sharing, settings, accounts | Postgres |
| The document lists already shown in this tab | Browser memory as well, until the tab closes or the person signs out (DOC-01) |
| Images and original Word files | Private S3 bucket |
| The document being edited | Browser memory, until the tab closes |
| Edits that are not saved yet | IndexedDB as well, until the server confirms them (COL-04) |
| Sign-in | An HTTP-only session cookie |
| Theme | A small cookie, so the page doesn't flash the wrong colors; the real setting is in Postgres |
| App code, fonts and icons | Browser cache. No user data. |

API and document responses are sent with `Cache-Control: no-store`, and the service worker ignores `/v1`, `/api/auth` and image requests.

**How a document opens**

1. The page names all files of the editor, so the browser loads them at once.
2. Meanwhile the app asks for a token and for the stored text (`GET /v1/documents/:id/state`).
3. The text is shown as soon as the editor has started, and can be edited. The menus load after it.
4. The live connection opens with the token, and both sides exchange what the other is missing ([decision 0022](decisions/0022-opening-a-document-fast.md)).

**How an edit travels**

1. The user types. ProseMirror updates and the binding writes to the Yjs document in memory.
2. The change goes to the server over the live connection, usually within a fraction of a second.
3. The server checks access, applies the update in memory and sends it to other people.
4. The update joins that document's **write queue**. About every 200 ms the queue **appends** the waiting updates to `document_updates` in one transaction.
5. After the commit, the server confirms those edits and the app shows "Saved".
6. After the commit, the server adds a **merge job** for the document to the background queue in Valkey. The job id is the document id, so only one waits per document.

```mermaid
sequenceDiagram
  participant E as Editor (browser)
  participant W as web process
  participant O as Other people
  participant Q as Write queue (in web)
  participant DB as Postgres
  participant V as Valkey
  participant K as worker process
  E->>E: ProseMirror and Yjs update in memory
  E->>W: Yjs update over the live connection
  W->>W: Check access, apply in memory
  W->>O: Send the update
  W->>Q: Add to the document's write queue
  Note over Q: About every 200 ms
  Q->>DB: Append waiting updates, in one transaction
  DB-->>Q: Committed
  Q-->>E: Confirm these edits
  E->>E: Show "Saved"
  Q-)V: Add a merge job for the document
  V-)K: Merge job, a few seconds later
  K->>DB: Merge, validate, refresh JSON copy and search index
```

**Two queues, two purposes**

| | Write queue | Background queue |
| --- | --- | --- |
| Purpose | Store edits quickly and in order | Slower work that can wait a few seconds |
| Where | Memory of the `web` process, one per open document | Valkey (BullMQ), run by the `worker` process |
| Does | Groups small edits into one database write | Merges updates into one state, validates it, refreshes the JSON copy and search index, creates automatic versions |
| "Saved" waits for it | Yes | No |
| If it fails | Retries; the status stays "Not saved" and the browser keeps the edits until confirmed | Retries with a delay, then alerts; no edits are lost, because they are already stored |

- Edits never wait in Valkey or the background queue before reaching Postgres. Otherwise the app could say "Saved" for text that isn't in the database. Jobs carry only ids and storage keys, never document content.
- Adding a merge job happens after the commit, so it can fail on its own, for example while Valkey restarts. Nothing is lost, because the edits are already in Postgres. Every minute the worker queues a merge for any document whose oldest row in `document_updates` is more than a minute old.
- If the write queue grows past its limit, the document becomes read-only until the database catches up.
- The merge job handles one document at a time, holding a Postgres advisory lock on that document. In one transaction it reads the waiting rows, merges them into `document_states`, and deletes **exactly the rows it read**, by their `seq` values, never "everything up to a number". A `seq` is handed out before its transaction commits, so a lower number can commit after a higher one was read; deleting by range would remove an edit that was never merged.
- Loading a document applies **every row still in `document_updates`** on top of the merged state, not only rows with a higher `seq`. Applying a Yjs update twice is harmless, so this is always safe.
- When the server shuts down for a deploy, it empties every write queue first.

The collaboration server's default behavior is to store after a delay. Step 5 therefore needs our own confirmation message, sent only after the database write. Build and test it in Phase 0.

**Why updates are appended, not overwritten:** Yjs updates can be merged in any order. Two server instances running side by side during a deploy therefore can't overwrite each other.

**When the connection drops**

Yjs lets people keep typing without a connection and merges everything when it returns. nib0 uses this, and keeps the edits in memory. From Phase 2, unsaved edits are also kept in the browser's storage, as a safety net (COL-04, below).

| Situation | What happens |
| --- | --- |
| 0–5 seconds | Reconnects quietly; status shows "Saving…" |
| Longer | Banner: "You're offline. Keep this tab open. Your changes will be saved when you're back online." Typing, undo and formatting all work. |
| Connection returns | Both sides exchange only what the other is missing, then merge. Status returns to "Saved". |
| After 10 minutes offline with unsaved edits | A stronger reminder with "Download a copy" |
| Closing or reloading the tab with unsaved edits | A warning. If the person continues, the safety net brings the edits back the next time they open the document in this browser. |
| Session expired while offline | Sign in again in a small window; the open document and its edits stay |

**The safety net for unsaved edits (COL-04)** covers a closed or reloaded tab, a browser crash, and a phone closing the page in the background:

- **What is kept:** only the Yjs changes the server hasn't confirmed, with the document's id, the account's id and the schema version. Never the whole document, its title or images. `y-indexeddb` isn't used, because it keeps whole documents.
- **When it is deleted:** as soon as the server confirms those edits. A normal day of work leaves nothing behind.
- **Coming back:** the next time the same account opens the document in this browser with a connection, the edits are merged, saved and then deleted, and the app says so. Another account never sees or sends them.
- **If they can't be merged:** when the document has a newer schema, or the person may no longer edit it, they are not sent. The app offers "Save my version as a new document" or a download, then deletes them. If the document itself can't be opened any more, only the typed words can be downloaded, because the edits can't be shown without it.
- **Signing out** with unsaved edits warns first, then deletes them. So does deleting the account in this browser. When a session only expires, they stay for the same account.
- **Limits:** edits not recovered within 30 days are deleted the next time the app opens. If storage is full or blocked, typing goes on as before and the warning on leaving says the edits would be lost.
- **What it doesn't promise:** browsers may clear this storage, and private windows drop it. After a crash on a shared computer, unsaved edits stay on its disk until the person returns or they expire. The Data Safety Plan covers this.

**What offline still can't do:** open a document without a connection, not even one with unsaved edits. New images wait in memory only, until the connection returns. Comments, sharing and Word import need a connection.

**Yjs features and how nib0 uses them**

| Yjs feature | Used for | Feature |
| --- | --- | --- |
| Automatic merging | Several people editing the same text at once | COL-01 |
| Shared types (`XmlFragment`, `Map`) | Text, page setup, styles, headers, footers, footnotes | 4.3 |
| Awareness | Live cursors, selections, names, who is here, idle status, following a person | COL-01, COL-02 |
| Offline merging | Typing without a connection in an open tab | COL-03 |
| State vectors | Sending only missing changes after a reconnect | COL-03 |
| Undo manager | Undoing only your own edits, grouped into steps | EDT-03 |
| Relative positions | Keeping comments and cursors on the right text | REV-01 |
| Update merging | Turning many small updates into one stored state | Background queue |
| Transaction origins | Knowing if a change came from this person, someone else, an import or a restore | Undo, versions |
| Saved states | Version history, restore and comparing versions | DOC-04, DOC-12 |

**Yjs features not used, and why**

| Feature | Reason |
| --- | --- |
| Whole documents in IndexedDB (`y-indexeddb`) | Decision D13: only unsaved edits may stay in the browser. Old copies would also outlive removed access and schema upgrades |
| Peer-to-peer connections (`y-webrtc`) | They bypass the server, so roles and saving couldn't be enforced |
| Subdocuments | Sub-pages are separate documents with their own access |
| Comments inside the Yjs document | Commenters can't edit the document (4.8) |
| Yjs 14 suggestions | Tested in Phase 6 before deciding (4.8) |

**When the server refuses an edit** (access was removed, the document was permanently deleted, or the app is out of date), the app explains why and offers "Save my version as a new document" in the user's own account, or a download.

**Scaling.** Run one `web` instance at first. Live documents are held in memory, so a second permanent instance requires Hocuspocus's Redis extension, which runs on the same Valkey. Add it in Phase 7, before public launch, because no one can edit while the server is down.

### 4.5 Server modules

| Module | Responsibility |
| --- | --- |
| `auth` | Better Auth: email and password, Google, GitHub, magic links, verification, reset, sessions |
| `documents` | Create, list, rename, duplicate, move, trash, restore |
| `folders` | Folder tree, starred, recent |
| `sharing` | Members, roles, invitations, link access, public links |
| `collab` | Connection checks, live rooms, storing updates, validation, disconnecting revoked users |
| `versions` | Automatic and named versions, restore |
| `comments` | Threads, replies, resolve, mentions |
| `images` | Upload permission, type and size checks, quotas, cleanup |
| `convert` | DOCX import and export, PDF export |
| `search` | Full-text search over documents the user can open |
| `notifications` | In-app and email notifications |
| `ai` | Provider proxy, streaming, quotas |
| `billing` | Plans, limits, signed webhooks |

Each module has routes, a controller, a service, a repository and DTOs. A DTO is a class that checks one request with a Zod schema from `packages/contracts`. Controllers contain no business rules. The code style is in `docs/decisions/0005-server-layout.md`.

**Background jobs** use BullMQ on Valkey, connected with `ioredis`: merging document updates, JSON copy and search index, automatic versions, DOCX and PDF conversion, email, trash purge, image cleanup, version thinning, account deletion.

### 4.6 Database

| Table | Key columns | Notes |
| --- | --- | --- |
| Better Auth tables | `user`, `session`, `account`, `verification` | Managed by Better Auth |
| `documents` | `id`, `owner_id`, `folder_id`, `parent_id`, `title`, `schema_version`, `meta`, `updated_at`, `deleted_at` | `parent_id` is for sub-pages, `folder_id` for folders |
| `document_updates` | `document_id`, `seq`, `update`, `user_id`, `created_at` | Append-only; merged into the state, then trimmed |
| `document_states` | `document_id`, `state`, `merged_at`, `held_at` | Merged Yjs state. `held_at` is set while the waiting edits fail validation. Loading applies every row still in `document_updates` on top (4.4). |
| `document_content` | `document_id`, `json`, `plain_text`, `search_vector` | Derived; can be rebuilt at any time |
| `document_versions` | `id`, `document_id`, `reason`, `name`, `content`, `schema_version`, `image_ids`, `created_by`, `created_at` | Automatic and named; the content is JSON ([why](design/phase-2.md#why-versions-hold-json-and-not-a-yjs-state)) |
| `folders` | `id`, `owner_id`, `parent_id`, `name` | |
| `document_members`, `folder_members` | target id, `user_id`, `role` | Folder access applies to what is inside |
| `user_settings` | `user_id`, `settings` | Theme, editor, default page setup, zoom, notifications |
| `invitations` | `email`, target id, `role`, `token_hash`, `expires_at` | For people without an account yet |
| `public_links` | `id`, `document_id`, `expires_at`, `revoked_at` | `/p/<id>`; always view-only |
| `comment_threads`, `comments` | `document_id`, `anchor`, `quoted_text`, `resolved_at` / `thread_id`, `author_id`, `body` | See 4.8 |
| `images` | `id`, `owner_id`, `storage_key`, `size`, `type` | |
| `document_images` | `document_id`, `image_id` | An image can be shown by several documents |
| `source_files` | `document_id`, `storage_key`, `report` | Original DOCX and its import report |
| `user_document_state` | `user_id`, `document_id`, `starred`, `last_opened_at` | |
| `notifications` | `user_id`, `type`, `payload`, `read_at` | |
| `subscriptions`, `ai_usage` | plan and period data | `ai_usage` never stores prompts or content |

**Tables and migrations.** Tables are defined with Drizzle ORM, each module in its own `<name>.tables.ts`, and row-level security policies are declared next to them. `drizzle-kit` generates SQL migrations into `apps/server/drizzle/`; each is read before it is merged.

**Database access rules**

- The running server connects as `inkframe_app`, which owns no tables and cannot bypass row-level security. Migrations run as `inkframe_owner`.
- Each request runs in a transaction that sets the current user with `set_config('app.user_id', …, true)`. Row-level security policies check ownership and membership against it.
- Two kinds of work act for no single user: the collaboration write queue, which stores edits from several people in one transaction, and worker jobs (merging, JSON copy and search index, versions, trash purge, image cleanup, account deletion). They connect as `inkframe_system`, which also owns no tables and cannot bypass row-level security. Its policies allow only what those jobs need: inserting into `document_updates`, merging and trimming document state, rebuilding derived tables, and deleting what a purge or account deletion names. The write queue checks each person's access when their update arrives (4.4, step 3) and stores their `user_id` on each row.
- The service layer checks access as well, so one mistake is caught by the other layer.
- The server creates document ids (UUIDs). A document exists on the server before the editor opens it.

### 4.7 Roles and sharing

| Action | Viewer | Commenter | Editor | Owner |
| --- | --- | --- | --- | --- |
| Read, export, print | ✓ | ✓ | ✓ | ✓ |
| Comment | | ✓ | ✓ | ✓ |
| Edit, suggest, accept suggestions, restore versions | | | ✓ | ✓ |
| Invite people | | | ✓ | ✓ |
| Change link access, transfer, delete | | | | ✓ |

- One function, `can(user, action, document)`, decides this for REST and collaboration.
- Viewers and commenters get a read-only live connection. The server drops any edit they send.
- Removing someone closes their live connection at once.
- Browsers connect to collaboration with a single-use token valid for about a minute, fetched over REST. This works even when the app and server are on different domains.

**Two ways to share**

| Way | Link | Can be revoked |
| --- | --- | --- |
| Invite people | Document URL | Yes |
| Public link | `/p/<id>`; view-only, no account needed | Yes, with optional expiry |

Public links only ever grant viewing. Commenting and editing need an account and an invitation (ACC-01).

### 4.8 Comments and suggestions

- **Comments** live in Postgres, not in the document, because commenters can't edit the document. Each thread stores a Yjs relative position, which follows the text as others edit, plus the quoted text as a fallback. If the text is deleted, the thread stays visible as "original text removed".
- **Suggestions** are marks in the document (`insertion`, `deletion`, `format_change`) with author and time. They match Word's tracked changes, so they survive DOCX in both directions.
- Before building suggestions, spend up to two days testing `prosemirror-suggest-changes` and the Yjs 14 suggestion support. Use one if it handles lists, tables and concurrent edits; otherwise build on the marks above.
- Suggesting needs the editor role at launch. Letting commenters suggest requires the server to prove an update contains only suggestions (open question Q4).

### 4.9 DOCX

**Import:** unzip → read the XML parts → convert to the nib0 model → validate → show a report.
**Export:** nib0 model → XML parts → zip.

The converter is plain TypeScript and runs only in the `worker` process. The browser uploads the file and receives a finished document, so no conversion code is sent to the browser.

**Fidelity levels**

| Level | Meaning | Content |
| --- | --- | --- |
| **A. Full** | Survives import and export with the same meaning and look | Text, bold and similar marks, the text colours in TXT-03, highlight, sizes, headings, named styles, alignment, indent, spacing, lists, links, tables with merged cells and shading, inline images, page breaks, paper size, margins, headers, footers, page numbers, footnotes; comments, tracked insertions and deletions once Review ships (Phase 6) |
| **B. Simplified** | Kept, but may look different | Other text colours (shown as the nearest swatch; the original value is kept for export), floating images (nearest left, right or centered placement), columns, sections with different page setups, themes, unusual fonts, equations |
| **C. Preserved as a picture or placeholder** | Visible, not editable | Charts, SmartArt, shapes, text boxes |
| **D. Dropped, with a notice** | Not imported | Macros, embedded objects, ActiveX, external data links |

- Every import shows what was simplified. The original file is kept with the document and can be downloaded.
- **Before comments and suggestions ship** (Phase 6, and not in the first release in 6.1), DOCX handles them like this:
  - A file with tracked changes asks before importing: "This file has tracked changes. Import it with all changes accepted, or with all changes rejected?" Nothing is imported until the person chooses, and the report records the choice.
  - Comments are not imported. The report lists each one with its text and the words it was on, and the original file keeps them.
  - Export from such a document has no comments or tracked changes, and the export dialog says so.
- nib0-only blocks export to the closest Word form: callouts as shaded one-cell tables, code blocks as a "Code" style, task lists with checkbox symbols, toggles expanded, Block mode columns as a table.
- **Page breaks will not match Word exactly,** because each program breaks lines its own way. The goal is the same content, styles and structure. Say this in the help pages.
- **Fonts:** every font a document can use is self-hosted, so text breaks into the same lines on every computer. The Word fonts in TXT-09 always show in open fonts with matching letter widths: Calibri in Carlito, Cambria in Caladea, Georgia in Gelasio, and Arial, Times New Roman and Courier New in Arimo, Tinos and Cousine, which have the letter widths of Liberation Sans, Serif and Mono. They load only when a document needs them. Any other font in a Word file (for example Verdana or Comic Sans MS) shows in the closest of the nine fonts and is listed in the import report as simplified (Level B). The original font name is kept for export.

**File safety:** limits on file size, unzipped size, entry count and XML depth; no external entities; no remote images fetched; the worker has a time and memory limit.

### 4.10 Pages, printing and PDF

- Page view splits text into sheets with one pure pagination function. Page positions are display-only and never stored in the document.
- **Rules:** at least two lines on each side of a split paragraph; headings stay with the next block; code, quotes, callouts, list items, table rows and images stay whole when they fit on a page; a page break block starts a new page.
- Pages are measured again 120 ms after typing stops, and only where an edit changed height or touched a page start.
- **Printing** uses the page starts from the screen and lays out each page as its own box, so headers, footers and numbers work in every browser.
- **Across browsers.** Pages are worked out in each person's browser. The same browser engine gives the same pages on every screen. Chrome, Firefox and Safari shape text slightly differently, so a page may break a line earlier or later from one engine to another, and a page number can differ by one between two people. Each browser prints its own pages; Download PDF always uses Chromium. Say this in the help pages.
- **Download PDF** renders the same print page in headless Chromium in the worker.

### 4.11 Images

- Images go straight to a private S3 bucket and are referenced as `nib-image:<id>`. Uploads and downloads use short-lived presigned URLs.
- An image shows a progress state while uploading. If the upload fails, the block offers Retry or Remove.
- The server checks real file type, size (10 MB to start) and the user's quota.
- Images nothing shows are removed: an hour after their document is permanently deleted, and by a weekly sweep for images over a day old. Images shown by a stored version are kept.

### 4.12 Editor and extensions

- ProseMirror holds the editor state. Angular reads it through signals and sends commands. It never keeps a second copy.
- Commands take node and mark types from the live schema, never from a static export.
- An `EditorExtension` can add nodes, marks, input rules, shortcuts, plugins, node views, and toolbar, slash and floating menu items. Several extensions may bind one key; they run in order until one handles it.
- Plugins reach Angular only through `EditorHooks`. Several editors can run on one page.
- If the extension list changes and the open document still needs a removed extension, the old list is kept.
- Browser-only code runs after render, so server rendering is safe.
- **New blocks must work with collaboration:** no positions stored as numbers, no state that depends on both sides of an edit arriving together.

### 4.13 Routes

| Route | Page | Rendering |
| --- | --- | --- |
| `/` , `/pricing`, `/help`, legal pages | Marketing and help | Prerendered |
| `/docs`, `/docs/folder/:id`, `/docs/shared`, `/docs/starred`, `/docs/trash` | Library | Client, prerendered shell |
| `/doc/:id` | Editor. An unknown id opens the library with a message. A signed-in person without access sees "Request access" (4.14). A signed-out person signs in first. | Client |
| `/new` | Creates a document and opens it | Client |
| `/p/:id` | Public link | Client, `noindex` by default |
| `/invite/:token` | Accept an invitation | Client |
| `/signin`, `/signup`, `/reset` | Account | Client |
| `/settings` | Theme, editor, app install, data, account, plan | Prerendered shell |
| `/editor` | Redirects to `/docs` | — |
| `**` | 404 | Client |

### 4.14 API conventions

- REST under `/v1`, versioned. Fields may be added; breaking changes need a new version. Requests and responses are defined once in `packages/contracts`, and an OpenAPI file is generated from them.
- Errors are `{ code, message, details? }`. Lists use cursors. Creating requests accept an idempotency key.
- Slow work returns a job id; the client polls `/v1/jobs/:id`.
- **Access errors.** Opening one document by its id (`GET /v1/documents/:id`, its stored text and the collaboration token) returns 403 with code `no_access` to a signed-in person who has no access, so the app can offer "Request access". Document ids are random UUIDs, so this tells them only that the link they already hold is real. It returns 401 to a signed-out person. Every other endpoint (lists, search, comments, versions, images, sharing) returns 404 for documents the person can't open, so nothing can be found by searching or guessing.

### 4.15 Hosting and environments

| Part | Development | Production |
| --- | --- | --- |
| App | `ng serve` | Vercel until a domain is bought |
| Server (`web`, `worker`) | Node.js | Render, Singapore |
| Database | Postgres 18 in Docker | Neon, Singapore |
| Files | RustFS in Docker (decisions/0003) | Amazon S3, Singapore; staging uses Mumbai |
| Job queue | Valkey 9 in Docker | Render Key Value (Valkey), Singapore, with disk persistence and the `noeviction` policy |
| Email | Mailpit in Docker | Resend (D29) |

- Staging deploys the branch `development`, and production will deploy `main` ([decision 0023](decisions/0023-branches.md)). Production is set up before the closed beta.
- Staging has its own database, bucket and keys, with made-up data only. Production data never leaves production.
- REST goes through the app's domain, so session cookies work. The WebSocket goes straight to Render with the token from 4.7. Vercel now supports WebSockets in public beta, but they run inside functions with a time limit, so they don't suit long editing sessions.
- Confirm where most users are before creating the production database. Its region can't be changed later.
- The domain `nib0.com` is registered but not connected yet. Connect it before the closed beta ([steps](staging.md#later-connect-nib0com)). The app and API then become `nib0.com` and `api.nib0.com`.

---

## 5. Feature catalog

**Phase** is when a feature ships ([section 6](#6-roadmap)).

### 5.1 Text and paragraphs

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| TXT-01 | Bold, italic, underline, strikethrough, inline code | Shortcuts and Markdown input rules | 1 |
| TXT-02 | Subscript, superscript, small text | | 1 |
| TXT-03 | Text color | 21 swatches stored by name: Automatic plus 10 hues in two tones (7.1), each with a light and a dark value. Pasted colours map to the nearest swatch; names are checked before reaching a style. | 1 |
| TXT-04 | Highlight | 8 pastel colors, readable in both themes; `==text==` imports; exports as `<mark>` | 1 |
| TXT-05 | Links | Allow-list of safe protocols; `Mod-K` | 1 |
| TXT-06 | Clear formatting | | 1 |
| TXT-07 | Document font | Sans (IBM Plex Sans), Serif (IBM Plex Serif) or Mono (IBM Plex Mono); set in Page setup; self-hosted | 1 |
| TXT-08 | Font size per selection | 6–96 pt, in points as in Word; − and + buttons, typed value or list; kept on paste from Word and Google Docs where the writer chose it | 1 |
| TXT-09 | Font per selection | 9 fonts stored by name: the three document fonts, plus Arial, Calibri, Cambria, Courier New, Georgia and Times New Roman, each shown in its self-hosted open match with the same letter widths (4.9). Only fonts with such a match are offered, so pages break the same on every computer. Each menu item is shown in its own font. | 1 |
| TXT-10 | Format painter | Copy formatting from one place to another | 5 |
| PAR-01 | Alignment | Left, center, right, justify; kept when the block type changes | 1 |
| PAR-02 | Indent and outdent | 8 levels of 36 pt (12.7 mm, Word's default step), stored in points so print and DOCX match; `Mod-]`, `Mod-[`; Backspace at the start outdents; in lists it nests items; Tab still leaves the editor outside lists and tables, and inside them after Esc | 1 |
| PAR-03 | Line spacing | Single, 1.15, 1.5, Double; own toolbar menu | 1 |
| PAR-04 | Named styles | Normal, Title, Subtitle, Heading 1–6 and custom; changing a style updates all its text; maps to Word styles | 5 |
| PAR-05 | Space before and after | In points, as in Word | 5 |

### 5.2 Blocks

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| BLK-01 | Paragraph, headings 1–6, quote, divider, hard break | | 1 |
| BLK-02 | Bullet, numbered and task lists | Nesting; switching type keeps content | 1 |
| BLK-03 | Code block | 15 languages, line numbers, wrap, copy | 1 |
| BLK-04 | Callouts | Info, warning, success, danger; `> [!TYPE]` in Markdown | 1 |
| BLK-05 | Tables | Header row, add and remove rows and columns, alignment, cell color, resize | 1 |
| BLK-06 | Images | Upload, paste, drag, URL, resize, caption, lightbox usable by keyboard; stored on the server; Retry if an upload fails | 1 |
| BLK-07 | Block drag handle | Works in Document and Block mode | 8 |
| BLK-08 | Merge and split table cells | Toolbar and menu; needed for DOCX | 5 |
| BLK-09 | Toggle block | Summary and collapsible content; `<details>` in HTML and Markdown; works in both modes | 8 |
| BLK-10 | Math (KaTeX) and diagrams (Mermaid) | | 8 |
| BLK-11 | Footnotes | Numbered; at the bottom of the page in Pages layout, at the end in Pageless; round-trips DOCX | 5 |
| BLK-12 | Table of contents | From headings, with page numbers in Pages layout | 5 |
| BLK-13 | Bookmarks and links inside the document | | 5 |
| BLK-14 | Image wrapping | Inline, left, right, centered | 5 |

### 5.3 Editing experience

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| EDT-01 | Slash menu and floating selection menu | | 1 |
| EDT-02 | Grouped toolbar with dropdowns | | 1 |
| EDT-03 | Undo and redo | Only your own edits; one step per action | 1 |
| EDT-04 | Placeholder | "Type / for commands…", also exposed to screen readers | 1 |
| EDT-05 | Find and replace | Match case, highlight all, replace one or all in one undo step; covers lists, tables, code | 1 |
| EDT-06 | Paste cleanup | Word, Excel and Google Docs; keeps lists, structure, pictures of Google Docs, and the sizes and fonts the writer chose; drops default colors, sizes and fonts; tested with real clipboard captures | 1 |
| EDT-07 | Status bar | Words, characters, reading time, selection count | 1 |
| EDT-08 | Outline panel | From headings; click to jump | 4 |
| EDT-09 | Focus mode and typewriter scrolling | | 8 |
| EDT-10 | Spell check | The browser's own | 1 |
| EDT-11 | Markdown source view | | 8 |
| EDT-12 | Keyboard shortcuts dialog | Searchable | 7 |

### 5.4 Documents and data

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| DOC-01 | Library | Search, templates, grid and list views. Lists already loaded stay in the tab's memory: going back to one shows it at once, then refreshes it quietly. The person's own changes show there right away. | 2 |
| DOC-02 | Autosave | Status as defined in 4.4; pending edits sent when switching documents; warning when leaving with unsaved edits | 2 |
| DOC-03 | Rename, duplicate, delete | | 2 |
| DOC-04 | Version history | Automatic every 10 minutes of editing, after 2,000 changed characters, and before large deletions and restores; named versions; preview; restore as a new edit. Automatic versions: all of them for a day, then one a day for 30 days, then one a week for as long as the document exists. Named versions stay until deleted. The versions panel explains this. | 2 |
| DOC-05 | Backup and restore | Download all documents, versions and images as one `.zip`, built by the worker; restore it into any account, merging or replacing | 2 |
| DOC-06 | Delete all my documents | Asks first; moves everything to the trash, or deletes it for good | 2 |
| DOC-07 | "Not saved" banner | Connection lost, storage quota reached or save refused; always offers "Download a copy" | 2 |
| DOC-08 | Image cleanup | Rules in 4.11 | 2 |
| DOC-09 | Folders | Nested; move by drag or menu | 2 |
| DOC-10 | Recent, Starred, Shared with me | | 3 |
| DOC-11 | Full-text search | Title and content; only documents the user can open | 3 |
| DOC-12 | Compare versions | Shows added and removed text between two versions, with the people who edited in that period | 6 |

### 5.5 Import and export

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| IO-01 | Export and copy as Markdown | Documented mapping; inline HTML where Markdown has no form | 2 |
| IO-02 | Web page (.html), print and save as PDF | Styled, images embedded, no network requests; `Mod-P` | 2 |
| IO-03 | Export JSON | Lossless | 2 |
| IO-04 | Import Markdown and HTML | Button or drag onto the library; one document per file | 2 |
| IO-05 | Download PDF directly | See 4.10 | 5 |
| IO-06 | Import DOCX | Levels in 4.9; import report; original kept | 5 |
| IO-07 | Export DOCX | Levels in 4.9 | 5 |

### 5.6 Page setup and printing

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| PAG-01 | Page setup | Layout; A3, A4, A5, Letter, Legal; orientation; Narrow, Normal, Wide or custom margins; live preview; "Set as default"; at least 50 mm of text width and height; Letter by default in the US and Canada, A4 elsewhere | 4 |
| PAG-02 | Print and PDF on the document's paper | Sizes written in millimeters; same fonts as the screen | 4 |
| PAG-03 | Pageless layout | Full canvas; 10% side margins, never under 32 px | 4 |
| PAG-04 | Pages layout | Sheet at real paper width; lines break as in print | 4 |
| PAG-05 | Ruler | Drag or keyboard; cm for A sizes, inches for Letter and Legal; can be hidden; not on phones | 4 |
| PAG-06 | Page color | Six named colors with light and dark values, AA contrast; printing it is optional | 4 |
| PAG-07 | Page break | `Mod-Enter` or slash menu; HTML and Markdown round trip | 4 |
| PAG-08 | Zoom | Fit width and 50–200%; saved with the user's settings | 4 |
| PAG-09 | Page view | Separate sheets with "Page 2 of 5" between them; same pages in print; also in the reader and version previews | 4 |
| PAG-10 | Headers, footers and page numbers | One plain line each; left, center or right; number top or bottom; optional first page without them | 4 |
| PAG-11 | Formatted headers and footers | Bold, links, logo, edited on the page; different odd and even pages | 5 |
| PAG-12 | Sections with their own page setup | A landscape page inside a portrait document | 8 |

Phones show both layouts reflowed to the screen; printing still uses the document's paper.

### 5.7 Accounts and storage

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| ACC-01 | Accounts | Required to create or edit documents. Email and password, magic link, Google, GitHub; verification and reset. | 2 |
| ACC-02 | Account deletion and full export | Deletion removes all server rows and files | 2 |
| ACC-03 | Sessions | See signed-in devices; sign out of one or all. Signing out leaves no documents behind in the browser. | 2 |
| ACC-04 | Team workspaces | Shared folders owned by a team, admin roles | 8 |
| SYN-01 | Server storage for everything | Rules in 4.4; the same documents on every device | 2 |
| SYN-02 | Save status and recovery | Saved, Saving, Offline, Not saved; "Save my version as a new document" when an edit is refused | 2 |
| SYN-03 | Trash | Restore for 30 days, then permanent deletion with versions and images | 2 |
| SYN-04 | Image storage | Quotas and cleanup; rules in 4.11 | 2 |

### 5.8 Sharing, collaboration and review

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| SHR-01 | Share dialog | People, link access, public link, native share sheet | 3 |
| SHR-02 | Public links | `/p/<id>`; view-only; revocable; optional expiry | 3 |
| SHR-03 | Invite people with roles | Viewer, commenter, editor; by email; request access; transfer ownership | 3 |
| COL-01 | Live collaboration | Cursors, selections, names and avatars; your undo affects only your edits | 3 |
| COL-02 | Presence tools | See who is here or idle; click an avatar to jump to or follow that person | 3 |
| COL-03 | Offline editing in an open tab | Keep typing without a connection; merges on return; rules in 4.4 | 2 |
| COL-04 | Safety net for unsaved edits | Edits that aren't saved survive a closed tab or a crash in the same browser; deleted once saved; rules in 4.4 | 2 |
| REV-01 | Comments | Threads, replies, resolve, reopen; round-trip DOCX | 6 |
| REV-02 | Suggestions | Insert, delete, format; accept or reject one or all; round-trip DOCX as tracked changes | 6 |
| REV-03 | Mentions | `@name` in comments notifies the person | 6 |
| NOT-01 | Notifications | In-app and email, for shares, comments and mentions; adjustable per type | 6 |

### 5.9 Platform

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| PLT-01 | Light and dark theme | | 1 |
| PLT-02 | Self-hosted fonts and icons | No third-party requests; checked in CI | 1 |
| PLT-03 | Installable app | Install from the sidebar or Settings; updates offer "Reload" once edits are saved; without a connection it shows a "You're offline" page | 2 |
| PLT-04 | Mobile editing | Toolbar above the keyboard, bottom sheets, 44 px targets, safe areas; tested on real iOS and Android devices | 7 |
| PLT-05 | Accessibility, WCAG 2.1 AA | | 7 |
| PLT-06 | Interface in several languages | Text kept in message files from Phase 1; translation later | 8 |

### 5.10 AI and plans

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| AI-01 | Writing assistant | Continue, summarize, outline, table from a description; improve, shorten, fix grammar, translate, change tone. Streams into a preview with Accept, Discard, Retry; Accept is one undo step. Sends only the selection, or the document when needed, and says so. | 8 |
| BIL-01 | Plans and limits | Free and Pro, Team later. The free plan covers writing, export and sharing within storage limits. Over a limit, documents stay readable and exportable. | 8 |
| BIL-02 | Pricing page and billing settings | Usage bars, Upgrade, Manage billing; payment on the provider's page, no card data in nib0 | 8 |

### 5.11 Block mode

| ID | Feature | Specification | Phase |
| --- | --- | --- | --- |
| BM-01 | Writing style per document | Document or Block; default in Settings; switching never changes content | 8 |
| BM-02 | Block canvas | No toolbar, Pageless, "Type / for commands" on the active empty line | 8 |
| BM-03 | "Turn into" in the slash menu | Paragraph, headings, lists, quote, callout, code, toggle; keeps text | 8 |
| BM-04 | Block handles | **+** inserts, **⋮⋮** opens the menu; tap on touch screens | 8 |
| BM-05 | Block menu | Turn into, Duplicate, Delete, Move, Color; `Mod-/` | 8 |
| BM-06 | Drag and drop | Blocks and list items, with a drop line; `Mod-Shift-↑` and `Mod-Shift-↓` | 8 |
| BM-07 | Select several blocks | Move, delete or turn into together | 8 |
| BM-08 | Page icon and cover | Emoji; image or gradient; shown in library and page tree | 8 |
| BM-09 | Sub-pages | Page link block with live title, sidebar tree, breadcrumbs, `[[` to link. Deleting a parent asks what to do with its children. Public links show only that page. | 8 |
| BM-10 | Columns | 2–4, adjustable; stack under 768 px; optional, last | 8 |

---

## 6. Roadmap

Phases run in order. Each ends with a gate that must pass before the next begins. Sizes are full-time weeks for one developer writing everything new: **S** up to 2 days, **M** up to 1 week, **L** 1–3 weeks, **XL** 3–6 weeks.

```mermaid
flowchart LR
  P0["0 Foundation"] --> P1["1 Editor"] --> P2["2 Documents<br/><i>first testers</i>"] --> P3["3 Sharing<br/><b>Alpha</b>"] --> P4["4 Pages"] --> P5["5 Word files<br/><b>Closed beta</b>"] --> P6["6 Review<br/><b>Open beta</b>"] --> P7["7 Launch<br/><b>Public launch</b>"] --> P8["8 Growth"]
```

### 6.1 Working alone

**Estimated work, from the sizes in each phase**

| Phase | Full-time weeks |
| --- | --- |
| 0 Foundation | 5–10 |
| 1 Editor | 9–22 |
| 2 Documents | 6–14 |
| 3 Sharing | 4–9 |
| 4 Pages | 6–15 |
| 5 Word files | 12–24 |
| 6 Review | 7–16 |
| 7 Launch | 5–13 |
| **Total to public launch** | **about 55–125** |

At 40 hours a week that is about 1.1–2.4 years. At 15 hours a week, beside a job, it is about 3–6.5 years.

These are planning ranges, not promises. They include tests but not illness, holidays or support work, so add about 20%. After Phase 1, compare real time with the estimate and correct the rest.

**First release for one developer.** Waiting for every phase would mean a very long time without users. Release a smaller version first, then add the rest in updates. No feature is removed from the plan.

| Area | In the first release | Added in updates |
| --- | --- | --- |
| Editor | All of Phase 1 | |
| Documents | Library, folders, accounts (password, Google), server storage, save status, offline typing in an open tab, versions, trash, images, Markdown and HTML | Backup file, magic links, GitHub, JSON export, templates |
| Sharing | Viewer and editor roles, live cursors, public links | Commenter role, full-text search |
| Pages | Both layouts, page view, printing, page numbers, simple headers and footers | Ruler, zoom, page color, outline |
| Word files | Import and export of text, named styles, lists, tables with merged cells, inline images, links, page setup, simple headers and footers | Footnotes, contents, bookmarks, wrapping, formatted headers, direct PDF; comments and tracked changes arrive with Review (4.9 says how they are handled until then) |
| Review | Nothing | Comments first, then suggestions, mentions, notifications, version comparison |
| Launch checks | Security review, restore drill, accessibility basics, privacy policy and terms | Library 1.0, full mobile pass |

This smaller release is roughly **35–85 full-time weeks**, a judgment based on the same sizes with the right-hand column left out. Pagination and Word files are most of the uncertainty. To get feedback sooner, invite a few testers at the Alpha, after Phase 3, once the first outside security review (9.3) is done, with a clear notice that it is a test version and that they should keep their own copies.

In the first release, the Word import report lists everything in the right-hand column as simplified. The DOCX gate applies to the supported list only.

**Rules for a solo project**

1. One phase, and one feature inside it, at a time.
2. Finish a feature fully (section 9.4) before starting the next.
3. Keep something you can use at the end of every phase. From Phase 2, write your own documents in nib0.
4. Buy or adopt what isn't special: Better Auth, Hocuspocus, BullMQ, Drizzle ORM, Playwright. Write your own editor extensions, pagination and DOCX converter.
5. Limit any spike to two days, then decide and record it.
6. Get an outside review of security before real users store documents. One person can't review their own access rules reliably.
7. Automate deploys, backups and alerts early. There is nobody else on call.

**Order for the first weeks**

1. Repository, CI and Docker services.
2. `model` with paragraph and text only.
3. A bare ProseMirror editor bound to a Yjs document in memory.
4. Server with sign-in, the `documents` table and access rules.
5. The collaboration endpoint, write queue, save confirmations and merge job.
6. Version guards, then the Phase 0 gate tests.
7. Staging deploy.
8. Design tokens and the six key screens. Only then start Phase 1.

### Phase 0: Foundation

Prove the riskiest path end to end before adding features.

| Work | Size |
| --- | --- |
| New repository as in 4.2: workspaces, import rules, CI (format, lint, types, tests, builds, third-party request check) | M |
| `packages/model`: schema, migrations, validation | M |
| Docker for Postgres, Valkey, RustFS and Mailpit; database roles, first migrations, row-level security | M |
| Server skeleton: auth, access function, errors, logs without content, job queue | M |
| Yjs binding (memory only), collaboration endpoint, write queue, save confirmations, connection-loss rules | L |
| Background job that merges updates and refreshes the JSON copy | M |
| Schema version guards (4.3) | M |
| Staging environment | S |
| Design tokens in code and the six key screens in both themes (7.1, 7.2) | M |

**Gate:** two browsers edit one plain document live. One loses its connection for 30 seconds, both keep typing, and they converge on reconnect. Killing the server right after "Saved" appears loses nothing. With the database paused, the status shows "Not saved", and the edits are stored when it returns. With the worker or Valkey stopped, editing and saving still work, and merges catch up when they return. After 10 minutes offline with edits on both sides, everything still merges. An older client is refused. A merge that runs while an edit with a lower `seq` commits late loses nothing (forced in a test). A second user can't read or write the document, and neither running database role can bypass row-level security. After closing the tab, the browser holds no document data.

### Phase 1: Editor

TXT-01 to TXT-09, PAR-01 to PAR-03, BLK-01 to BLK-06, EDT-01 to EDT-07, EDT-10, PLT-01, PLT-02.

| Work | Size |
| --- | --- |
| Extension system | L |
| Toolbar, floating menu, slash menu | L |
| Text and paragraph formatting | L |
| Lists, code, callouts | L |
| Tables | XL |
| Images with upload to storage | M |
| Find and replace, paste cleanup, status bar | L |

**Gate:** every feature passes its tests alone and with two people editing at once. Typing stays under 16 ms per key on a 5,000-word document. Paste tests use real clipboard captures.

**After this gate, set the launch date** from measured speed.

### Phase 2: Documents

Detailed design: [design/phase-2.md](design/phase-2.md).

DOC-01 to DOC-09, IO-01 to IO-04, ACC-01 to ACC-03, SYN-01 to SYN-04, COL-03, COL-04, PLT-03.

| Work | Size |
| --- | --- |
| Library with lists kept in memory, folders, templates, trash | L |
| Accounts, settings, deletion, export | L |
| Save status, recovery, sessions | M |
| Offline editing in an open tab: banner, reminders, waiting images, expired session | M |
| Safety net for unsaved edits: keep, bring back, refuse, sign-out | M |
| Version history | L |
| Image quotas and cleanup | S |
| Backup, restore, storage errors | M |
| Markdown, HTML and JSON | M |
| Installable app and offline page | S |

**Gate:** a document made on one computer opens on another with its images and can be restored to an older version. Account deletion leaves no rows or files. A full quota, a refused save and a lost connection each show the right message and a way to keep the text. A check confirms that localStorage and caches never hold user content, and that IndexedDB holds only unsaved edits and is empty after "Saved" and after signing out. Unsaved edits come back after the browser is killed, and never for another account.

### Phase 3: Sharing → Alpha

SHR-01 to SHR-03, COL-01, COL-02, DOC-10, DOC-11.

| Work | Size |
| --- | --- |
| Roles, invitations, link access, share dialog | L |
| Live cursors, presence and following | M |
| Public links | M |
| Search and library views | M |
| Convergence test suite: random edits in text, lists, tables and code by three clients, with disconnects | L |

**Gate:** all clients always converge to a valid document. Before anyone can share, no typed text is lost and no block appears twice when one person changes a block's kind or moves a list item while another types in it (decision 0013). Every role is tested against every action over REST and collaboration. A removed person is disconnected within a few seconds. Before alpha users are invited, an outside security review of accounts, access rules, database roles, storage, roles, invitations and public links is done, and its serious findings are fixed.

### Phase 4: Pages

PAG-01 to PAG-10, EDT-08.

| Work | Size |
| --- | --- |
| Page setup and both layouts | L |
| Ruler, page color, page break, zoom | L |
| Pagination and page view | XL |
| Printing, headers, footers, page numbers | L |
| Outline panel | S |

**Gate:** a 12-page test document has the same pages on screen and in print, in Chrome, Firefox and Safari. Two people using the same browser on different screens see the same page breaks. Across the three browsers, the test document's page breaks differ by at most one line per page. Page view adds no typing delay.

### Phase 5: Word files → Closed beta

IO-05 to IO-07, PAR-04, PAR-05, BLK-08, BLK-11 to BLK-14, PAG-11, TXT-10.

| Work | Size |
| --- | --- |
| Test set: at least 100 real documents (letters, resumes, reports, contracts, forms), from Word, Google Docs and LibreOffice, with permission to use them | M |
| Named styles and paragraph spacing | L |
| Merged cells, footnotes, contents, bookmarks, image wrapping, formatted headers | XL |
| DOCX import, report, original file | XL |
| DOCX export | XL |
| PDF download | M |
| Limits and fuzz tests for bad files | M |

**Gate (DOCX):**

- Every file in the test set imports without an error or lost text.
- Exported files open in Word without a repair message.
- Level A content is unchanged after import → export → import, checked automatically.
- At least 90% of the test set is rated "good enough to keep working on" by a person comparing it with Word.

### Phase 6: Review → Open beta

REV-01 to REV-03, NOT-01, DOC-12.

| Work | Size |
| --- | --- |
| Suggestion spike (4.8) | S |
| Comments and mentions | L |
| Suggestions | XL |
| Notifications and email | M |
| Compare versions | L |
| Comments and tracked changes in DOCX | L |

**Gate:** comments stay on the right text through concurrent edits. Accepting or rejecting suggestions is correct in lists and tables. Both round-trip through Word.

### Phase 7: Launch → Public launch

PLT-04, PLT-05, EDT-12, and hardening.

| Work | Size |
| --- | --- |
| Accessibility audit and fixes, including a screen reader pass | L |
| Real iOS and Android devices | M |
| Second live instance with the Hocuspocus Redis extension on Valkey, health checks and alerts | M |
| Security review; restore drill; load test of live rooms; response compression and caching | L |
| Landing page, help, supported Word features page, social cards, sitemap | M |
| Privacy policy, terms, data processing agreements, review for India's DPDP Act and GDPR | M |
| `@nib0-ui/editor` 1.0 and READMEs | L |

**Gate:** no critical or serious accessibility or security issue open. A backup was restored successfully in the last 30 days. Every public claim has a passing test or check behind it.

### Phase 8: Growth

Independent tracks, ordered by user demand after launch.

| Track | Features |
| --- | --- |
| Plans | BIL-01, BIL-02. First if hosting costs require it. |
| Block mode | BM-01 to BM-09, BLK-07, BLK-09, then BM-10 |
| AI | AI-01 |
| Teams | ACC-04, PAG-12 |
| Technical writing and focus | BLK-10, EDT-09, EDT-11 |
| Languages | PLT-06 |

### If time runs short

Cut in this order, without breaking the architecture: PDF download (IO-05), formatted headers (PAG-11), contents and bookmarks (BLK-12, BLK-13), suggestions (REV-02). **Don't cut** the Phase 0 gate, the convergence tests, or the DOCX gate. Anything cut is removed from the marketing claims too.

---

## 7. Design and UX standards

### 7.1 Visual direction

**Idea: a sheet of paper on a cool desk.** The page is the brightest thing on screen and everything around it is quiet. Google Docs and Word both use blue, so nib0 uses **mulberry**, an ink color, and only for the main action, the active control and the current selection.

Every pair below was checked against WCAG AA: text is at least 4.5:1 and control outlines at least 3:1 on the desk, page and panel colors.

| Token | Use | Light | Dark |
| --- | --- | --- | --- |
| `--nib-desk` | Area around the page | `#ECEDF1` | `#14151B` |
| `--nib-page` | Page, dialogs, menus | `#FFFFFF` | `#1E2028` |
| `--nib-panel` | Toolbar, sidebar, side panels | `#F7F7FA` | `#191A21` |
| `--nib-line` | Dividers (decorative) | `#D9DBE3` | `#343744` |
| `--nib-control` | Outlines of fields and buttons | `#7C8092` | `#747990` |
| `--nib-text` | Text | `#1C1D26` | `#ECEDF2` |
| `--nib-muted` | Secondary text | `#5C5F70` | `#A3A7B8` |
| `--nib-accent` | Main button, with white text | `#8A2C5B` | `#A63D70` |
| `--nib-accent-text` | Links, active icons, focus ring | `#8A2C5B` | `#F09ABF` |
| `--nib-accent-soft` | Active control background | `#F6E6EE` | `#3A1F2E` |
| `--nib-success` | Success text | `#23704A` | `#6CCB98` |
| `--nib-warning` | Warning text | `#855600` | `#E8B45A` |
| `--nib-danger` | Errors and deleting | `#B23510` | `#FF8F70` |

**Text colours (TXT-03).** Automatic uses `--nib-text`. The other 20 are ten hues in two tones; "deep" always looks darker. Each value has at least 4.6:1 contrast on the page and all six page colours in its theme. Printing and export use the light values.

| Hue | Light | Light deep | Dark | Dark deep |
| --- | --- | --- | --- | --- |
| Gray | `#696C75` | `#41444D` | `#B9BDC7` | `#8B8F99` |
| Red | `#CF2A29` | `#8E000B` | `#FEA69C` | `#F9574E` |
| Orange | `#AE5105` | `#723202` | `#FFA978` | `#E66C00` |
| Brown | `#986002` | `#623C01` | `#F0B164` | `#BF8332` |
| Olive | `#707004` | `#474700` | `#C1C34C` | `#939403` |
| Green | `#007D38` | `#005021` | `#56D57B` | `#11A54D` |
| Teal | `#097974` | `#044D4A` | `#24D3CB` | `#01A09A` |
| Blue | `#016BD0` | `#004387` | `#8FC0FF` | `#2D8FFF` |
| Purple | `#874CD4` | `#5F18A4` | `#CBB0FE` | `#AA71FC` |
| Pink | `#C22D84` | `#860257` | `#FFA0CD` | `#EC57A8` |

- On a highlight, comment mark or selection, coloured text uses the tone with more contrast: **Light deep** in the light theme and **Dark** in the dark theme. Those keep at least 4.6:1 on all eight highlights. The stored name doesn't change.
- Add these to the design system as `--nib-ink-<hue>` and `--nib-ink-<hue>-deep`. Until then, this table is the source for them.

- **Type:** IBM Plex Sans for the interface, 14 px, with 12, 13, 16, 20, 28 and 40 px for the rest. Plex Sans, Serif and Mono are the three document fonts. All are open source and self-hosted.
- **Document defaults:** 11 pt text and 1.15 line spacing, close to what people expect from Word and Google Docs.
- **Shape:** 4 px spacing steps. Corners are 4 px on controls and 8 px on menus and dialogs. The page has square corners, like paper.
- **Depth:** one soft shadow under the page and one under floating menus. Everything else uses dividers.
- **Focus:** a 2 px ring in `--nib-accent-text` with a 2 px gap, never removed.
- **Motion:** 120–180 ms, only to show where something came from. Off when reduced motion is set.
- **Color never works alone.** Deleting, errors and suggestions also have an icon, a label or a line style. Danger buttons always name the action, because mulberry and red can look alike.
- **People:** eight presence colors, checked in both themes, always shown with a name.
- **Source of truth:** the [nib0 design system](https://claude.ai/artifact/KyAYkj7BtKxu5gjC5pDkTG) holds the full token list, 35 components with previews, and usage rules. If it differs from this section, the design system wins.
- **Code:** tokens are CSS variables in `packages/editor/styles`, mapped to Tailwind CSS v4 and Angular Material in the app. Components never contain raw color values.

### 7.2 Editor layout

```mermaid
block-beta
  columns 5
  title["Title bar · 52 px — back · Title · Saved · people here · Comment · Share"]:5
  toolbar["Toolbar · 48 px — undo, redo · Style · Font 11 · B I U A · align · lists · insert · Editing"]:5
  outline["Outline<br/>240 px"]:1
  canvas["Ruler · 24 px<br/><br/>Page on the desk"]:3
  side["Side panel · 320 px<br/>Comments · Suggestions · Versions"]:1
  status["Status bar · 28 px — 1,204 words · 5 min ··· Page 2 of 5 · A4 · 100%"]:5
```

| Element | Specification |
| --- | --- |
| Title bar | 52 px (48 on phones): back, title, save status, people here now, comment, Share, more menu |
| Toolbar | 48 px, sticky, one row. Items that don't fit move into "More tools". Ends with the editing mode: Editing, Suggesting or Viewing. |
| Ruler | 24 px, above the page; hidden under 768 px |
| Canvas | Pages: paper-sized sheets on the desk color, 24 px apart. Pageless: one full page-colored surface. |
| Outline | 240 px on the left, can be closed; closed by default under 1280 px |
| Side panel | 320 px on the right; one panel with Comments, Suggestions and Versions as tabs |
| Status bar | 28 px: counts on the left; page, layout and zoom on the right |
| Block mode | No toolbar; optional cover image, page icon beside the title, handles in the left margin, page tree in the sidebar |

Design these screens in both themes before Phase 1: editor, library, share dialog, page setup, sign-in, and the phone editor.

### 7.3 States every screen covers

| State | Standard |
| --- | --- |
| Loading | Skeletons for pages, inline spinners in buttons |
| Empty | Icon, one line, one action |
| Error | A banner with a way forward |
| Not connected | The rules in 4.4: banner, editing continues, "Download a copy" |
| No access | "Request access", or sign in with another account |
| Read-only | Clear label; editing controls hidden |
| Out of date | "Reload to continue"; edits saved first |
| Feedback | Up to 3 toasts at the bottom, 3 seconds each; destructive actions confirm |
| Disabled | 40% opacity and a tooltip with the reason |

### 7.4 Mobile (under 768 px)

Full-width page with 16–20 px padding, 16 px input text to stop iOS zooming, one scrolling toolbar row above the keyboard, menus and Share as bottom sheets, comments as a sheet, no ruler. Every control on touch screens is at least 44 px.

### 7.5 Accessibility

WCAG 2.1 AA in both themes. Icon buttons have labels; toggles expose their state. The toolbar, slash menu and ruler use the correct roles, and the slash menu sets `aria-activedescendant`. Dialogs trap focus and close with Esc. Menus don't take focus from the editor. Screen readers hear when people join, when a comment is added, and when a suggestion starts and ends, without interrupting typing.

---

## 8. Editor library (`@nib0-ui/editor`)

| Area | Plan |
| --- | --- |
| Entry points | `@nib0-ui/editor`, `/core`, `/toolbar`, `/ui`, `/styles`, and a new `/collab` |
| Dependencies | Angular, CDK and Material as peers. Yjs only through `/collab`, which uses `@nib0-ui/model/ydoc`; the other entry points never import Yjs, so simple uses stay small. A CI check fails if Yjs appears in their bundles. |
| `<nib-editor>` inputs | `initialDoc`, `editable`, `extensions`, `showToolbar`, `showStatusBar`, `mobileToolbar`, `debounceMs`, `defaultPageSetup`, `showRuler`, `mode` |
| Outputs | `changed`, `historyRequested` |
| Methods | `loadDoc`, `flush`, `getJSON`, `getHtml`, `getMarkdown`, `loadMarkdown`, `loadHtml`, `openPageSetup` |
| Services and helpers | `EditorService` commands and signals, `createExtension`, `DEFAULT_EXTENSIONS`, converters, `sanitizeHtml`, `VisualViewportTracker`, `<nib-ruler>`, `PAPER_SIZES`, `PAGE_COLORS` |
| Host interfaces | `CollabProvider`, `CommentStore`, `ImageStore`, `AiProvider`, and a page resolver for sub-pages |
| Block mode | Minor release: block handles, toggle, page link and columns extensions, grouped as `BLOCK_MODE_EXTENSIONS` |
| Versions | Semantic versioning. Schema additions are minor with migrations; removing a node or mark is major. Changelog kept. |
| Docs | 5-minute setup, extension guide, shortcut and extension reference, live playground |
| Checks | Published with `@nib0-ui/model` and `@nib0-ui/convert`; independent build, no app imports, size tracked per entry point, a test app installs the packed package in CI |
| Release | From CI on a tag, after a dry run |

---

## 9. Quality and security

### 9.1 Tests

| Layer | Covers | Tool |
| --- | --- | --- |
| Model | Schema, migrations, validation, sanitizers | Vitest |
| Converters | Markdown, HTML, JSON and DOCX round trips | Vitest and the DOCX test set |
| Collaboration | Random concurrent edits, dropped connections, save confirmations, version guards | Vitest, seeded so failures repeat |
| Server | Every route, role and limit, against a real Postgres | Vitest |
| Components | Editor, toolbar, dialogs | Angular test runner |
| End to end | Typing, paste, IME, tables, sharing, two users, lost connection, a killed browser, nothing left in the browser after saving | Playwright in Chrome, Firefox and Safari's engine |
| Print | Page starts on screen against print | Playwright and PDF text comparison |
| Accessibility | Automated checks on every page, plus keyboard passes | Playwright with axe |

### 9.2 Budgets

| Measure | Budget |
| --- | --- |
| First load of the app (compressed) | 150 kB; editor loaded only on `/doc/:id` |
| Typing | Under 16 ms per key on 5,000 words, also with 5 people editing |
| Editor ready with a warm cache | Under 1 s on a mid-range phone |
| Edits shown to others | Under 300 ms within the same region |
| Edit confirmed as saved | Under 1 s for 95% of edits |
| DOCX import | Under 10 s for 50 pages |
| Landing page Lighthouse performance | 90 or more |

### 9.3 Security

| Area | Controls |
| --- | --- |
| Accounts | HTTP-only cookies, `Secure` and `SameSite=Lax`; email verified before creating documents; breached passwords refused; no hint whether an email has an account; no third-party CAPTCHA |
| Requests | Zod checks on everything, body limits, rate limits, origin checks, CORS allow-list, security headers, strict content security policy |
| Access | Service checks and row-level security; tests sign in as two users for every resource |
| Collaboration | Short-lived tokens, role checked per connection and again on change, message and document size limits. A merged document that fails validation is held back and the last good state is kept. |
| Content | Pasted HTML through a page that is never shown and the schema (decision 0021), imported HTML through DOMPurify and the schema; styles and links through sanitizers |
| Files | Private bucket, presigned URLs, type and size checks, DOCX limits from 4.9 |
| Data | TLS and encryption at rest; standard encryption, not end-to-end; nothing stored in the browser except unsaved edits, until they are saved (4.4); database backups with point-in-time restore, tested; S3 versioning so deleted files can be recovered for 30 days; queue jobs in Valkey hold ids and storage keys only, never document content. After an account is deleted, its data also leaves backups within 30 days. |
| Operations | Separate keys per environment, no secrets in the repository or browser, logs without document content, dependency scanning |
| AI | Keys on the server; provider set not to train on or keep content; no prompts stored |

Get an outside security review before the first testers store documents, which is before the alpha (Phase 3, D31), and review again before the closed beta, before launch, and before AI and billing go live. Detailed controls belong in the Data Safety Plan.

### 9.4 Definition of done

- [ ] Works in light and dark, on desktop and mobile, and with the keyboard only.
- [ ] All states in 7.3 are handled.
- [ ] Works with two people editing and after a dropped connection.
- [ ] Stores nothing about the user in the browser, except unsaved edits through the safety net (4.4).
- [ ] Undo is one step.
- [ ] Markdown, HTML and DOCX behavior is tested, or the limit is documented.
- [ ] Server access is tested with a user who should be refused.
- [ ] No new third-party requests; budgets respected.
- [ ] Marketing and help updated in the same change.

---

## 10. Success metrics

The app contains no analytics. Use server totals and voluntary feedback only.

| Goal | Measure | Source |
| --- | --- | --- |
| Adoption | Accounts; documents; documents with two or more people | Server totals |
| Word files | Imports and exports; failure rate by error code, without content | Server totals |
| Retention | Accounts active in week 4 | Server totals |
| Reliability | Uptime; time to confirm a save; refused saves; documents held back by validation | Server monitoring |
| Library | npm downloads, dependents | npm, GitHub |
| Quality | Open bugs by severity; reports users choose to send | GitHub, "Report a problem" |
| Launch readiness | Phase gates passed | CI |

---

## 11. Decisions

### 11.1 Decided

| # | Decision |
| --- | --- |
| D1 | Name nib0, until 2026-12-25 Inkframe ([decision 0012](decisions/0012-renamed-to-nib0.md)); library `@nib0-ui/editor`; selector `<nib-editor>` |
| D2 | Everything is new: repository, code, design and colors |
| D3 | A Google Docs and Word replacement for everyday documents; no databases, sheets or slides |
| D4 | Angular 22 with signals and server rendering; CSS variable tokens, Tailwind CSS v4, Angular Material |
| D5 | ProseMirror directly, without a wrapper framework |
| D6 | Yjs is the document engine from Phase 0 |
| D7 | Page setup lives in the Yjs `settings` map, because root attributes aren't synced |
| D8 | One repository for app, server and packages |
| D9 | Node.js server with Express, Better Auth, Postgres and S3, as a modular monolith with `web` and `worker` processes |
| D10 | Yjs updates go through a short in-memory write queue and are appended to Postgres before "Saved" is shown. Merging, JSON and search run as background jobs, queued in Valkey after the commit. |
| D11 | The server refuses clients with an older schema than the document |
| D12 | Edits merge; a refused edit can be saved as a new document |
| D13 | All documents and user data are stored on the backend. The browser keeps only edits that aren't saved yet, in IndexedDB, and deletes them once they are (changed 2026-12-24, [decision 0008](decisions/0008-unsaved-edits-in-the-browser.md)). Documents open only with a connection. An account is required to create or edit. |
| D14 | Own DOCX converter, running only in the worker; originals kept, imports show a report |
| D15 | Comments live in Postgres; suggestions are marks in the document |
| D16 | Background jobs use BullMQ on Valkey from the start. The same Valkey carries the Hocuspocus Redis extension when the second live instance is added, before public launch. Tables and migrations use Drizzle ORM. |
| D17 | Sharing is by invitation or by a revocable, view-only public link; there are no links that carry the document inside the URL |
| D18 | Markdown is only for import and export |
| D19 | Page view is display-only; page positions are never stored |
| D20 | Block mode edits the same document and is never called "Notion mode" |
| D21 | All fonts are self-hosted; matching fonts for Word files load only when needed. A font is offered only if it has a self-hosted open face with the same letter widths. |
| D22 | Standard encryption, not end-to-end |
| D23 | No analytics in the app, no third-party CAPTCHA, breached passwords refused |
| D24 | AI goes through the server, for signed-in users only |
| D25 | App on Vercel, server on Render, database on Neon, all in or near Singapore; the live connection goes straight to Render |
| D26 | Staging is fully separate and holds only made-up data |
| D27 | `model` and `convert` are published with the editor library, at the same version |
| D28 | The smaller first release in 6.1 is shipped, together with "Download everything" but without restoring it (2026-12-26) |
| D29 | Email goes through Resend (2026-12-26) |
| D30 | Each person has 1 GB for images to start with; text doesn't count (2026-12-26) |
| D31 | Testers are invited at the Alpha, after Phase 3. One outside security review before it covers accounts, storage and sharing (2026-12-26) |

### 11.2 Open

| # | Question | Recommendation | Needed by |
| --- | --- | --- | --- |
| Q2 | Launch date | Decide from the speed of Phases 1 and 2 | End of Phase 2 |
| Q4 | May commenters suggest edits? | Not at launch | Phase 6 |
| Q5 | Is the library open source, and under which license? | Decide before collecting outside contributions | Phase 7 |
| Q6 | Payment provider | A merchant of record that handles taxes (Dodo Payments or Paddle) | Phase 8 |
| Q7 | Plans and prices | Free and Pro; test a price near $5 a month | Phase 8 |
| Q8 | Offer a guest mode, with documents on the server and deleted after 7 days unless the person signs up? | Not in the first release; consider it if sign-up puts people off | After launch |

---

## 12. Risks

| Risk | Impact | Response |
| --- | --- | --- |
| Scope is too large for one developer | High | Smaller first release (6.1), phase gates, the cut list in section 6, no Phase 8 work before launch |
| Everything depends on one person | High | Automated deploys and backups, written decisions, an outside security review |
| Known editor and browser traps cost time | Medium | The tests in Appendix C are written first |
| Word files don't look right | High | Real test files, stated levels, import report, original kept, careful claims |
| An app update damages live documents | High | Version guards, additive changes first, a version saved before each migration |
| Data loss while saving | High | Append before confirming, connection-loss rules, versions, restore drills |
| Collaboration breaks tables, lists or suggestions | High | Convergence tests from Phase 0; every block tested with two people |
| Server data breach | High | Two layers of access checks, least-privilege roles, security reviews |
| Offline edits lost when a tab closes, crashes or is closed by the phone | High | Safety net for unsaved edits (COL-04), clear banner, warning on leaving, reminder after 10 minutes, download. Browsers may still clear the storage. |
| Screen and print pages differ | Medium | One set of rules, same fonts, checks in three browsers |
| Pagination slows typing | Medium | Measure after pauses, only near changes; budget checked in CI |
| Server outage stops everyone from working | High | Health checks and alerts, automatic restart, deploys that hand over live documents, and a second instance sharing Valkey before public launch |
| Harmful DOCX files | Medium | Limits, separate process, fuzz tests |
| All user documents sit in one place | High | Two access layers, encryption, least-privilege keys, security review, no document content in logs |
| Costs of storage, conversion and AI | Medium | Quotas from the start, plans in Phase 8 |
| Wrong database region | Medium | Confirm users' location first |
| Queued jobs are lost when Valkey restarts | Medium | Disk persistence and `noeviction` in every environment; merge jobs are re-queued from Postgres every minute; other jobs record their state in Postgres so they can be queued again |
| Provider lock-in | Low | Standard Postgres, S3 and the Redis protocol (Valkey), interfaces for the rest |
| Safari zoom and mobile or IME problems | Medium | Real-device tests, IME tests, Safari checks in the Phase 4 gate |

---

## Appendix A: Keyboard shortcuts

`Mod` is Ctrl on Windows and Linux, ⌘ on macOS.

| Action | Shortcut | Markdown rule |
| --- | --- | --- |
| Bold, italic, underline | `Mod-B`, `Mod-I`, `Mod-U` | `**text**`, `_text_` |
| Strikethrough | `Mod-Shift-S` | `~~text~~` |
| Inline code | `Mod-Shift-M` | `` `text` `` |
| Subscript, superscript | `Mod-Shift-,`, `Mod-Shift-.` | `~text~`, `^text^` |
| Small text | `Mod-Alt-7` | |
| Highlight | `Mod-Alt-H` | `==text==` (import) |
| Clear formatting | `Mod-\` | |
| Paragraph, heading 1–6 | `Mod-Alt-0`, `Mod-Alt-1` to `6` | `# ` to `###### ` |
| Bullet, numbered, task list | `Mod-Shift-8`, `7`, `6` | `- `, `1. `, `[ ] ` |
| Quote, code block, divider | | `> `, ```` ```lang ````, `---` |
| Align left, center, right, justify | `Mod-Shift-L`, `E`, `R`, `J` (as in Google Docs); also `Mod-L`, `E`, `R`, `J` (as in Word) | |
| Indent, outdent | `Mod-]`, `Mod-[`; in lists also `Tab`, `Shift-Tab` | |
| Next, previous table cell | `Tab`, `Shift-Tab` | |
| Hard break | `Shift-Enter` | |
| Page break | `Mod-Enter`; checks the task in task lists, leaves the block in code | |
| Callout | | `> [!NOTE]` and the other kinds |
| Controls of a code block, callout or table | `Esc`, then `Tab` | |
| Link | `Mod-K` | |
| Undo, redo | `Mod-Z`, `Mod-Y` or `Mod-Shift-Z` | |
| Find, replace | `Mod-F`, `Mod-H` (macOS `Mod-Shift-H`) | |
| Next, previous match | `Enter`, `Shift-Enter`, or `Mod-G`, `Mod-Shift-G` | |
| Print | `Mod-P` | |
| Add comment | `Mod-Alt-M` | |
| Block menu; move block (Block mode) | `Mod-/`; `Mod-Shift-↑`, `Mod-Shift-↓` | |

## Appendix B: Built-in extensions

| Group | Extensions |
| --- | --- |
| Essentials | `doc`, `paragraph`, `text`, `hard_break`, `history` (replaced by Yjs undo when `/collab` is used) |
| Inline | `bold`, `italic`, `underline`, `strike`, `code`, `subscript`, `superscript`, `textColor`, `small`, `highlight`, `fontSize`, `fontFamily`, `clear_formatting` |
| Blocks | `heading`, `blockquote`, `code_block`, `text_align`, `indent`, `line_spacing`, `divider` |
| Lists | `list`, for all three kinds ([decision 0014](decisions/0014-lists.md)) |
| Inserts | `table`, `callout`, `link`, `image` |
| Aids | `search`, `placeholder`, `paste_cleanup` |
| Pages | `page_setup` (with `page_break`) |
| Word and review | `named_styles`, `paragraph_spacing`, `footnote`, `table_of_contents`, `bookmark`, `header_footer`, `suggestions`, `comments`, `collaboration` |
| Block mode | `block_handles`, `toggle`, `page_link`, `columns` |
| Later | `math`, `diagram`, `ai` |

## Appendix C: Tests to write first

These are known traps in browser editors, printing and sign-in. Write a test for each before building the feature.

| Area | What to get right |
| --- | --- |
| Keyboard | Several extensions bind Tab. Run them in order until one handles it. |
| Browser shortcuts | Some keys belong to the browser (`Mod-L`, `Mod-R`, `Mod-J`, `Mod-Shift-M` and others). Test every shortcut in Appendix A in Chrome, Firefox and Safari on Windows, macOS and Linux. Where the browser won't give a key up, keep the other shortcut for that action and list only that one. |
| Schema | Commands must use the live schema. ProseMirror compares node types by identity. |
| Several editors | Widgets and events belong to one editor, never to `window`. |
| Saving | Send pending edits when leaving a document or hiding the page, not when the component is destroyed. |
| Save confirmation | Never show "Saved" on send, only after the server's confirmation. |
| Office paste | Office also puts a picture of the selection on the clipboard. Prefer the text. |
| Colors | The text color goes inside the highlight mark, or highlighted text loses its color. |
| Table rows | No fixed heights; rows fit their text. |
| Screen and print | Use the same fonts, letter spacing, ligature setting and `white-space: break-spaces`, or lines break differently. |
| Page color in print | Use an `@page` background to cover the whole sheet. |
| Page headers in print | Firefox and Safari ignored `@page` margin boxes. Draw each page as its own box, slightly shorter than the paper. |
| Paper size | Write sizes in millimeters. Safari didn't support the `landscape` keyword. |
| Page start in lists | Start a page before the whole list item, or its bullet or checkbox stays behind. |
| Zoom | Drag handles, image resizing and table resizing must convert between screen and page pixels. Keep a stable scrollbar gutter. |
| Page measuring | Skip while text is being composed (IME). Find line starts by binary search. |
| Phones | Follow `visualViewport` on iOS and use `interactive-widget=resizes-content` on Android. Toolbar taps must not close the keyboard. |
| Database roles | Neither running role (`inkframe_app`, `inkframe_system`) may own tables, or it can bypass row-level security. |
| Merging updates | Delete exactly the rows that were merged, never a `seq` range: a lower `seq` can commit after a higher one. |
| Sign-in | Join a Google sign-in to a password account only when that account's email is verified. |

## Appendix D: References

- [y-prosemirror: root document attributes aren't synced](https://discuss.yjs.dev/t/y-prosemirror-missing-doc-attrs/510)
- [Yjs: unknown nodes when old and new clients mix](https://discuss.yjs.dev/t/handling-unknown-nodes-marks-in-prosemirror-schema/3683)
- [Hocuspocus: schema versioning discussion](https://github.com/ueberdosis/hocuspocus/discussions/443)
- [Hocuspocus 4 upgrade guide](https://tiptap.dev/docs/hocuspocus/getting-started/upgrade) and [Redis extension](https://tiptap.dev/docs/hocuspocus/server/extensions/redis)
- [prosemirror-suggest-changes](https://github.com/handlewithcarecollective/prosemirror-suggest-changes)
- [Yjs 14 versioning and track changes, FOSDEM 2026](https://archive.fosdem.org/2026/schedule/event/8VKQXR-blocknote-yjs-prosemirror/)
- [WebSockets on Vercel Functions](https://vercel.com/docs/functions/websockets)
