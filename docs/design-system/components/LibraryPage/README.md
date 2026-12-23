# LibraryPage

The home of a signed-in person: all their documents.

- "New document" in the sidebar is the only main button.
- Templates sit in one row above the documents. The person can hide the row, and it stays hidden.
- Search looks through titles and text. Results replace the grid and show the matching words.
- Sort by last edited, name or created. Grid or list is saved with the person’s settings.
- Drop a Word, Markdown or HTML file anywhere on the page to import it. Show a mulberry outline around the page while dragging.
- Select several documents with Shift or Ctrl to move or delete them together.
- **States:** `Skeleton` cards while loading, `EmptyState` with no documents, and the offline `Banner` when the connection is lost. Cards can’t be opened while offline, and the banner says so.
- The heading follows the sidebar: Recent, Starred, Shared with me, Trash or a folder’s name.
- Trash shows "Deleted 3 days ago" on each card, with Restore and Delete for good.
