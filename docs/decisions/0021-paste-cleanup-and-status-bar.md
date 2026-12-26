# 0021: Paste cleanup and the status bar

**Date:** 2026-12-25

## Decision

- `pasteCleanup` is one of the default extensions. It rewrites the HTML another program copied as plain HTML that the document format already reads. **The document format doesn't change**, and what nib0 itself copied is left as it is.
- **Structure stays, and so does what the writer chose.** Headings, lists, tables, links, bold and the like stay. So do colors, highlights, alignment, indent, line spacing, sizes and fonts that the writer chose. What a program does to all text goes: the colors of styles, links and web pages, and its normal sizes and fonts.
- **Sizes and fonts come only from Word and Google Docs.** A size stays when it is neither the normal one of its block there nor in nib0. A font nib0 has stays by name, except the normal one of the program. Another serif font becomes Plex Serif, one with letters of equal width Plex Mono, and any other the font of the document. The first version dropped all of them, and a page with a large title came out as plain text.
- **Pictures of Google Docs stay.** They are on the clipboard as data, or as an address of Google that the server copies ([decision 0019](0019-images.md)). No other address is followed, because it could tell someone who pastes. In nib0 an image is a block, so one after some text goes below its paragraph.
- **No DOMPurify**, although the plan names it. The HTML is read in a page that is never shown, where nothing runs or loads, and only what the schema allows reaches the document. A browser test checks this. HTML that is put in a page as it is, such as an import, will need it.

## What it reads

| From | What needs work |
| --- | --- |
| Word | Lists are paragraphs with a bullet or a number as text. "Title" becomes heading 1, quote styles become a quote, and the number of a numbered heading stays as text |
| Word on the web | A list of its own for each item, with the level beside it |
| Excel, Google Sheets | The format of a cell is in a class. One cell alone is text, not a table. Excel writes `###` for a date in a narrow column; the plain text it copies too has the date, and it is used when all other cells are the same in both |
| Tables from any program | The background of a cell becomes the closest of nib0's eight cell colors |
| Google Docs | Lists directly in lists, empty paragraphs as line breaks, pictures of checkboxes |
| VS Code | Several lines become a code block, in their language where the browser passes it on (Chromium). One line, or a Markdown or text file, is text |
| Web pages | Gray text and text on a dark background lose their color |

- Line spacing becomes one of the four nib0 has. About 1.15, the normal one in Word and Google Docs, is stored as nothing.
- Several blocks pasted in an empty line take its place, so the first one keeps its alignment. Lines of code stay a block of their own, also in the middle of a text.

## How it was checked

- Unit tests use HTML that Word 365 and Excel 365 wrote when they saved a document as a web page, shortened. It is almost what they copy, but not a capture of the clipboard.
- 91 public captures from Word 2016 and later and from Google Docs, in several browsers, were pasted in Chromium and Firefox. No word was lost. They have a license of their own, so they are not in this repository.
- Five public documents of Google Docs were copied in a real browser in December 2026, and pasted with their pictures. The HTML of Word on the web and JetBrains is written from how it is known to look.
- Six captures of our own are in `paste/captures`, each with what it has to become: Word (twice), Excel, Google Docs, Google Sheets and VS Code, copied by hand on Windows in December 2026. The paths of temporary folders and the id of Google Docs were made neutral. A new capture must hold only text made for the test, because this repository is public.

## The status bar

- `<nib-status-bar>` shows words, characters with spaces, and minutes to read at 240 words a minute. With text selected it counts that, and says so.
- It counts a moment after a change, at most every 0.3 s, and reads only blocks that changed. So it is no part of the work for each key.
- A word is what stands between spaces and has a letter or a digit. Each Chinese or Japanese letter is a word.
- Page, paper and zoom join it with their features. Phones don't show it, as designed.

## Known limits

- Text doesn't go around a picture, and a picture that was cropped or turned in Google Docs is shown whole. In a table cell it has its own size, or less.
- Headings are always bold, and the space around paragraphs is that of nib0.
- Pictures of web pages are left out.
- Images in a Word document are on the disk of the computer, and the browser doesn't let a page read them. They are left out, without a message.
- A second paragraph of a list item in Word ends the list. The next item goes on with its number.
- Text in a script without spaces between words, such as Thai, counts as one word.
