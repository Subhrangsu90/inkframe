# Phase 2 design: Documents

- **Date:** 2026-12-26
- **Status:** Accepted, with the [answers](#1-questions-for-the-developer) of 2026-12-26

How Phase 2 is built: tables, routes, jobs, screens and the order of work. What each feature must do is in the [product plan](../product-plan.md#phase-2-documents); this file doesn't repeat it. Where building shows that something here is wrong, change this file in the same pull request.

## 1. Questions for the developer

All answered as recommended on 2026-12-26.

| # | Question | Answer | Needed before |
| --- | --- | --- | --- |
| 1 | Build the smaller first release (Q1 in the plan)? Templates, JSON export, magic links, GitHub sign-in and restoring a backup then come later. | Yes | Step 4 |
| 2 | Keep "Download everything" in the first release, without restoring it? The plan moves the whole backup file to later. | Yes. People can then take their documents with them before they delete their account. | Step 13 |
| 3 | How much space for images does each person get? | 1 GB. Text doesn't count. | Step 8 |
| 4 | Invite testers at the end of Phase 2, or only at the Alpha, after Phase 3? | At the Alpha. One outside security review then covers sharing too. | Step 15 |
| 5 | Email provider (Q3 in the plan)? | Resend, which staging already uses. Email reaches other people only once `nib0.com` is connected. | The first tester |
| 6 | Launch date (Q2 in the plan)? | Decide after Phase 2, when there are two phases to measure | The end of Phase 2 |

## 2. Tables

New tables and columns. All have row-level security. "Owner" means `owner_id` is the current user.

| Table | Columns | `inkframe_app` may | `inkframe_system` may |
| --- | --- | --- | --- |
| `folders` | `id`, `owner_id` (cascade), `parent_id` (cascade), `name`, `created_at` | Everything but another owner, for the owner | Nothing |
| `documents` | + `folder_id` | + set `folder_id`; delete **only when `deleted_at` is set** | + delete only when `deleted_at` is more than 30 days ago |
| `document_images` | `document_id` (cascade), `image_id` (cascade), `created_at`; both ids are the key | Read if the document can be read. Add if the document is theirs **and** they can already open the image, or have just uploaded it | Read, delete |
| `images` | `document_id` goes away | Read if a document they can read shows it | + read, delete |
| `document_versions` | `id`, `document_id` (cascade), `reason`, `name`, `content`, `schema_version`, `image_ids`, `created_by` (set null), `created_at` | Read, rename and delete, for the owner | Read, add, delete |
| `document_states` | + `changed_since_version` | As now | As now |
| `document_updates` | As now | + add, for their own document, with their own `user_id` | As now |
| `user_settings` | `user_id` (key, cascade), `settings`, `updated_at` | Everything, for that person | Nothing |
| `exports` | `id`, `user_id` (cascade), `status`, `storage_key`, `created_at`, `finished_at` | Read and add, for that person | Read, update, delete |

- **Folders and documents have the same owner.** `(folder_id, owner_id)` and `(parent_id, owner_id)` refer to `folders (id, owner_id)`, so the database refuses anything else.
- **Deleting a document** removes its edits, state, content, versions and image links by cascade. Cascades run as the owner of the tables, so `inkframe_app` needs no rights on them. Tried in Postgres 18.
- **Who may open an image** is decided by the function `can_open_image(id)`, which runs with the rights of `inkframe_owner`. Policies on `images` and `document_images` that look at each other make Postgres stop with "infinite recursion". The function checks the current user itself and answers only yes or no.
- **`images.document_id`** is copied into `document_images` first and dropped in a later migration. The old server still runs for a moment during a deploy.

### Why one image can belong to several documents

An image pasted into another document, or a duplicated document, gets a row in `document_images`. The file isn't copied and the text doesn't change. Deleting one document leaves the image in the other.

The browser asks for this row when an image is pasted, and goes on asking until it has an answer. Closing the page before that gives the usual warning. The server checks that the person can open the image. It is never derived from the document's text: otherwise writing `nib-image:<id>` would be enough to see someone else's image.

### Why versions hold JSON and not a Yjs state

Measured with 5,000 words edited in 200 sessions:

| | Plain | Compressed |
| --- | --- | --- |
| Yjs state | 122 kB | 36 kB |
| JSON | 32 kB | 5 kB |

Showing, comparing and restoring a version need only the JSON. It is also free of the deleted text a Yjs state may still describe. `content` is `{ body, settings }`, because page setup will live in the Yjs `settings` map (D7).

## 3. Routes

All need a session. A document, folder or version the person may not use answers 404, except opening a document (section 4.14 of the plan). Bodies are checked with contracts in `packages/contracts`.

### Documents

| Route | Does | Own errors |
| --- | --- | --- |
| `GET /v1/documents` | + `folderId`, `sort` (`updated`, `name`, `created`) and `query` (words in the title) | |
| `POST /v1/documents` | + `folderId` and `content`, see below | 400 `invalid_content`, 413 over 5 MB, 503 if the tab is newer than the server |
| `PATCH /v1/documents/:id` | + `folderId`, or null for no folder. Moving isn't an edit, so the time stays | 404 `folder_not_found`, as everywhere a folder is named |
| `POST /v1/documents/:id/duplicate` | A new document, "Copy of …", in the same folder, without the history | 404 for one in the trash, 503 if its text can't be read |
| `POST /v1/documents/move` | `ids` (up to 100) and `folderId` | Leaves out what is in the trash |
| `POST /v1/documents/trash` | `ids`, or `all: true` | |
| `POST /v1/documents/delete` | `ids`, or `all: true` for the whole trash. For good | Leaves out what isn't in the trash |

The last three answer with the ids they changed. One that is missing doesn't stop the others.

**Creating a document with content** is one operation, used by import, duplicate, templates and "Save as a new document". The body holds ProseMirror JSON and the tab's schema version. In one transaction the server migrates and validates it, adds the document, stores the content as its first Yjs edit, and links the images the person can open. Either all of it exists or nothing does.

### Folders

| Route | Does | Own errors |
| --- | --- | --- |
| `GET /v1/folders` | All of them, as a flat list | |
| `POST /v1/folders` | `name`, `parentId` | 409 `too_many_folders` (500), 409 `too_deep` (10 levels) |
| `PATCH /v1/folders/:id` | `name`, `parentId` | 409 `folder_in_itself`, 409 `too_deep` |
| `DELETE /v1/folders/:id` | Deletes it and the folders inside. **Their documents go to the trash** | |

Changing folders, and putting a document in one, holds a lock for that person. So two moves at once can't make a circle, and a document can't go into a folder that is being deleted. A document in the trash keeps its folder and is back in it when it is restored. A document restored from the trash after its folder is gone appears under All documents.

### Versions

These need the right to edit, not only to read: a version can show text that was removed on purpose.

| Route | Does | Own errors |
| --- | --- | --- |
| `GET /v1/documents/:id/versions` | A page of versions without their content, newest first | |
| `GET /v1/documents/:id/versions/:versionId` | One version, migrated to the document's schema | |
| `POST /v1/documents/:id/versions` | Saves the document as it is now. `name`, or `reason: "before_restore"` | 409 `too_many_versions` (100 named), 503 if the last edits can't be stored |
| `PATCH …/:versionId` | `name`. Naming an automatic version keeps it | |
| `DELETE …/:versionId` | Deletes it | |

### Images, settings, account and jobs

| Route | Does | Own errors |
| --- | --- | --- |
| `POST /v1/documents/:id/images/link` | `imageIds` (up to 100) that were pasted. Answers with those it linked | |
| `POST /v1/documents/:id/images` and `/copy` | As now, within the person's space | 409 `quota_full` |
| `GET /v1/account/storage` | Bytes used and allowed | |
| `GET` and `PATCH /v1/settings` | Theme, grid or list, sort order | |
| `POST /v1/exports`, `GET /v1/jobs/:id`, `GET /v1/exports/:id/file` | "Download everything" (section 5) | 409 `export_running` |
| `/api/auth/*` | Better Auth has these already: name, email, password, list and end sessions, delete the account | |

**Space** is the size of all images shown by documents the person owns, each counted once. It is checked before the upload with the size the browser gives, and again with the real size when the file has arrived. The second check holds a lock for that person, so many uploads at once can't pass it together.

### Limits on requests

A small counter in Valkey, for each person (`limit.middleware.ts`):

| What | Limit |
| --- | --- |
| Changing requests | 240 a minute. An upload is two of them, so 120 would leave no room for anything else |
| Images from the web | 60 a minute, 300 a day. One import may bring 50 |
| Uploads | 60 a minute |
| New documents with content, and duplicates | 30 a minute together |
| Exports | 3 a day |

Over the limit: 429 `too_many_requests` with `Retry-After`. While Valkey is down requests are let through, because people must be able to go on working. Edits don't count: they go over the live connection. The browser tests share one account, so they turn the limits off with `REQUEST_LIMITS=off`, which production refuses.

## 4. Versions

**Automatic versions are made by the merge job.** Before it replaces the content, it saves the old one as a version if any of these is true:

- The newest version is more than 10 minutes old.
- At least 2,000 characters changed since the newest version. `changed_since_version` counts them: for each merge, what lies between the unchanged start and the unchanged end of the text.
- This merge removes at least 1,000 characters, or half of a text longer than 200.

Saving what is about to be replaced, and not the new content, also keeps the last state of the day before. `created_at` is the time that state was merged. Empty content is never saved. Upgrading a document to a newer schema saves a version too.

**A named version** first waits until the last edits are stored, then merges, then copies the content.

**Restoring happens in the browser.** The open tab saves a `before_restore` version, then replaces the content in one edit. That edit is an ordinary one: other people see it at once, "Saved" means the same as always, and Ctrl+Z takes it back. Tried with 5,000 words: 21 ms, 9.5 kB sent, and undo gives back exactly what was there.

**Thinning** runs every day. Automatic versions from the last 24 hours all stay, then the last one of each day for 30 days, then the last one of each week. Days are counted in UTC. Named versions stay.

## 5. Background jobs

All run in the worker as `inkframe_system`. Each can run twice without harm.

| Job | When | Does |
| --- | --- | --- |
| Merge | As now | + automatic versions |
| `trash-purge` | Every hour | Deletes documents that have been in the trash for 30 days |
| `image-cleanup` | Every hour | Deletes images over an hour old that no document links to: first the file, then the row, while the row is locked |
| `image-links` | Every week | Removes links older than a day whose image is in neither the content nor a version. Leaves out documents with waiting edits |
| `version-thinning` | Every day | Section 4 |
| `export` | On request | Builds a `.zip` with every document as HTML and Markdown, and the images. Deletes it after 24 hours |

## 6. Unsaved edits in the browser (COL-04)

The rules are in section 4.4 of the plan. This is how they work.

**Storage:** the IndexedDB database `nib0`, with one store `unsaved`. A record holds the account's id, the document's id, the schema version, a tab id, the number of its last edit, the Yjs update and the time. Nothing else. The session has to tell the browser the account's id, which it doesn't yet.

| Moment | What happens |
| --- | --- |
| An edit isn't confirmed after 1 second | It is written, together with the others that wait. A normal "Saved" takes about 0.3 s, so usually nothing is written at all. |
| The tab is hidden or closed | What waits is written at once |
| The server confirms edit number _n_ | This tab's records up to _n_ are deleted |
| 100 records of one tab | They become one |
| The document is opened and connected | Records of this account and document are applied as ordinary edits, and deleted once confirmed. "Your unsaved changes from 14:05 are back." |
| The app starts | Records older than 30 days are deleted. The library says which documents have unsaved changes on this computer. |
| Signing out, or deleting the account | A warning, then the account's records are deleted |

Two tabs don't need to know about each other: applying the same edit twice changes nothing.

**When the edits can't go back**

| Case | What the person gets |
| --- | --- |
| The document has a newer schema, or the person may only view it | "Save my version as a new document" or "Download a copy". The edits are applied to a copy in memory, never to the document. |
| The document is in the trash | "Restore it to get your changes back" |
| The document is gone, or the person has no access any more | **Only the typed words, as a text file.** |

The last case was missing in the plan. Unsaved edits are kept without the document, and without it they can't be shown: tried with Yjs, they give an empty page. The words can still be read from the edits, without formatting and without knowing where they belonged.

**Not covered:** images that were still waiting to be uploaded. They are too large to keep. The block then says that the image wasn't uploaded, and offers "Remove".

## 7. Save problems and sessions

One banner at a time, and the most serious wins. Every "Not saved" offers "Download a copy", an HTML file made in the browser from what is on the screen. It holds the images the browser can still get, and says if some are missing.

| Situation | Message | Action |
| --- | --- | --- |
| Offline for more than 5 seconds | "You're offline. Keep this tab open. Your changes will be saved when you're back online." | |
| Offline for 10 minutes with unsaved edits | "Your changes from the last 10 minutes aren't saved yet." | Download a copy |
| The server can't store edits | "Your changes aren't saved right now. We keep trying. Keep this tab open." | Download a copy |
| The document is over 20 MB | "This document is too large, so your last changes weren't saved." | Download a copy |
| No space for images | "The image wasn't added. Your storage is full." | Manage storage |
| Not allowed to edit any more | "Your last changes weren't saved. You can only view this document now." | Save as a new document |
| The session ended | "You've been signed out. Sign in again to save your changes." | Sign in |
| A newer version of nib0 | "nib0 was updated. Reload to continue." | Reload |

- **Signing in again** opens a small window with the sign-in page, also for Google. It tells the tab when it is done. If it is another account, nothing is sent: "Sign in as the person who made these changes".
- **Signing out another device** must also end its live connection. The collaboration token carries the session's id, and Better Auth's hook for deleted sessions closes that session's connections.
- **The device list** shows the browser, the system and when it was last used. It shows no IP address.

## 8. Deleting an account

1. The person types their password. With Google only, the sign-in must be less than a day old, otherwise they sign in again first. The dialog offers "Download everything".
2. Better Auth's `beforeDelete` hook moves all documents to the trash and deletes them for good, as that person.
3. Better Auth deletes the sessions, sign-in methods and the user. Folders, settings and exports go by cascade.
4. This browser's unsaved edits and memory are cleared, and all live connections end.
5. `image-cleanup` removes the files within about an hour.

If step 2 or 3 fails, the account still exists and the person can try again.

## 9. Import and export

- `packages/convert` turns Markdown and HTML into document JSON and back. It runs in the browser, and in the worker for exports. It is loaded only when someone uses it.
- **Import** (`.md`, `.html`, up to 5 MB, 20 files at once): HTML goes through DOMPurify and the schema. Embedded images are uploaded, up to 50 from the web are copied by the server. Afterwards a toast says what was left out.
- **HTML export** has its images inside, no scripts, and makes no network requests. Fonts are named, not embedded.
- **Markdown export** is one `.md` file, or a `.zip` with the images beside it if there are any.
- **Print** (`Mod-P`) uses the browser's own dialog with styles for paper, always light. Real pages come in Phase 4.

## 10. Screens

Designs are in [design-system/components](../design-system/components). There is none for Settings: it follows `SidePanel`, `Field` and `Dialog`, and this file is changed when it is drawn.

| Screen | Loading | Empty | Error | Offline |
| --- | --- | --- | --- | --- |
| Library, folder | Skeleton cards | "No documents yet", New document | Banner, Try again | The loaded list stays, cards can't be opened |
| Search results | The old list, dimmed | "No document has “…” in its title" | Banner, Try again | Searches the loaded list and says so |
| Trash | Skeleton cards | "The trash is empty" | Banner, Try again | Restore and Delete for good are disabled, with the reason |
| Versions panel | Skeleton rows | "Versions appear here as you write" | Line in the panel, Try again | "Connect to see older versions" |
| Version preview | Skeleton page | – | Back to the document, and a toast | As above |
| Settings | Skeleton fields | – | Beside the field, the old value stays | Fields disabled, with the reason |

- **Folders:** the sidebar shows them as a tree, as a file explorer does. The arrow before a folder opens it there: first the folders in it, then its documents, the newest first and 50 at a time. They are loaded when it is opened. What can be done with a folder is in the menu beside its name on its own page, so the sidebar stays quiet. A folder's page lists its documents. The folders inside it are only in the sidebar. A document or a folder can be dragged onto a folder; "No folder" is only in the dialog.
- **Library on a phone:** the sidebar is a drawer. Moving works by menu, because dragging doesn't.
- **Dragging** always has the same action in a menu, for the keyboard too.
- **Deleting for good** names what it deletes, and for many documents how many. Moving to the trash doesn't ask, and offers Undo.
- **Theme:** the choice is also kept in `localStorage`, as one word, so the page doesn't flash. It says nothing about the person's documents.
- **Installing:** a service worker of our own keeps only the offline page. The app's files stay in the normal browser cache, so nobody is stuck on an old version. It never touches `/v1`, `/api/auth` or images.

## 11. Order of work

One pull request each. Each leaves staging working.

| # | Step | Contains |
| --- | --- | --- |
| 1 | Image links | `document_images`, `can_open_image`, pasting into another document |
| 2 | Documents with content | Create with content, duplicate, delete for good, limits on requests |
| 3 | Folders | Table, routes, sidebar, moving by menu and drag |
| 4 | Library | Settings table, theme, title search, sorting, list view, selecting several, trash screen |
| 5 | Export and print | HTML, Markdown, print |
| 6 | Import | Markdown and HTML, by button and drag |
| 7 | Versions, server | Automatic versions, thinning, routes |
| 8 | Cleanup and space | Trash purge, image jobs, 1 GB limit |
| 9 | Versions panel | List, preview, names, restore |
| 10 | Save problems | Section 7, without the sessions list |
| 11 | Unsaved edits | Section 6 |
| 12 | Account settings | Name, email, password, devices; a time limit for the leaked-password check |
| 13 | Download everything, install | Export job, offline page |
| 14 | Deleting an account | Section 8, and "Delete all my documents" |
| 15 | Gate | The tests below, Release Plan, Data Safety Plan |

Step 5 comes before 10, because "Download a copy" needs the HTML export. Step 7 comes before 8, because the image cleanup has to know which images versions still show. Step 13 comes before 14, because the dialog for deleting an account offers the download.

## 12. Tests

Besides the usual ones (section 9.4 of the plan):

- **Two accounts** for every new route and table: the second one gets 404, and nothing at all when it asks the database directly.
- **Images:** a stranger's image can't be linked. An image stays while one document or version shows it, and its file is gone after the last one.
- **Versions:** text typed just before a large deletion is in a version. Restoring while someone else types gives both people the same document.
- **Unsaved edits:** the browser is killed while offline, then opened again. Another account sees nothing. After "Saved" and after signing out, IndexedDB is empty.
- **Account deletion:** the test reads the list of tables from the database and looks for the person's id in each column, so a table added later can't be forgotten. The bucket has none of their files.

**Known limit:** if someone types in a block at the moment another person restores a version, those words can be lost, as when a block changes its kind ([decision 0013](../decisions/0013-headings-quotes-dividers.md)). It is solved before sharing, in Phase 3.
