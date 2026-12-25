# 0019: Images

**Date:** 2026-12-25

## Decision

- Document format version 9 adds `image` and `caption`. Older documents are valid as they are.
- **A document holds only an id**, `nib-image:<id>`, never an address. The file is in a private bucket that speaks the S3 API ([decision 0003](0003-rustfs-for-local-s3.md)). A signed address works for minutes.
- **The app makes the id**, so the image is in the text at once and its upload goes on behind it. Trying again uses the same id, and a file that has arrived is never replaced.
- **The browser sends the file straight to the bucket.** The signature fixes its type and size. The server then reads the first bytes, and only a real PNG, JPEG, GIF or WebP is shown to anyone. The limit is 10 MB. SVG is refused, because it can hold scripts.
- **`GET /v1/images/:id/file` answers with a redirect** to a signed address. So the page can use one address that stays the same, load images as they come into view, and check access each time.
- **An image from the web is copied by the server.** Readers never contact another site, which would tell it who reads. The server asks only public addresses and checks that again after each redirect.
- A caption is text of the document, so it can be searched and formatted. The width is a share of the text's width, so it fits on every screen and on paper.
- An image can hold several captions, though the app adds one. Two people can add one at the same moment, and the Yjs binding deletes a block that isn't valid.

## The editor library knows no server

The app gives `images(store)` an `ImageStore` with `upload`, `copy`, `url` and `isReady`. Without it, the library has no images button.

- While a file is on its way, and after it failed, it exists only in that tab. The status says "Saving…" or "Not saved", and closing the tab asks first. A failed upload starts again by itself when the connection is back.
- Someone else sees "This image isn't uploaded yet." Their browser asks again, less and less often.
- Text that is copied from Office brings a picture of itself. The text wins.

## Tools

- The design system has no image yet. The tools follow the link menu and the table tools: a row beside the selected image, and a form for the description and for a new image. The larger view fills the window with the color of the desk.
- Pictures in text from Google Docs are kept too ([decision 0021](0021-paste-cleanup-and-status-bar.md)).
- With the keyboard, the arrow keys stop at an image, and Tab then goes to its tools, or to "Try again" when it failed.

## Known limits

- Nothing deletes files yet. The row in `images` stays when its document is deleted, so that the clean-up in Phase 2 finds the file. Quotas, and a limit on how often the server gets images from the web, come then too.
- An image pasted into another document still belongs to the first one. It needs a copy of its own before documents can be shared or deleted for good.
- Photos keep what the camera wrote into them, which can be the place. This must be solved before sharing.
- In a document of 5,000 words, the larger view opens in about 245 ms on a slow phone. The limit is 200 ms. The browser has to switch off the whole page behind it.
- Staging needs a bucket first ([staging.md](../staging.md)).
