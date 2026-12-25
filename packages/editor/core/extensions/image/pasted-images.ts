import { toImageId, toImageSource } from '@nib0-ui/model';
import type { Slice } from 'prosemirror-model';

/** Says in pasted HTML where the file of an image is: its address, or the file itself. */
export const COPY_FROM = 'data-copy-from';

/** The file in a `data:` address, or null when it can't be read. */
function toFile(address: string): Blob | null {
  const [, type, data] = /^data:(image\/[a-z0-9.+-]+);base64,([\s\S]*)$/i.exec(address) ?? [];
  if (!type) return null;
  try {
    return new Blob([Uint8Array.from(atob(data!), (letter) => letter.charCodeAt(0))], { type });
  } catch {
    return null;
  }
}

/** The images in what is pasted. They get an id while the HTML is read, and are sent only if they stay. */
export class PastedImages {
  private readonly found = new Map<string, Blob | string>();

  constructor(private readonly add: (source: Blob | string, id: string) => void) {}

  read(html: string): string {
    this.found.clear();
    // What nib0 copied has none. `cleanHtml` takes the mark off everything else.
    if (!html.includes(COPY_FROM) || html.includes('data-pm-slice')) return html;
    const { body } = new DOMParser().parseFromString(html, 'text/html');
    for (const image of body.querySelectorAll(`img[${COPY_FROM}]`)) {
      const address = image.getAttribute(COPY_FROM)!;
      const source = address.startsWith('data:') ? toFile(address) : address;
      image.removeAttribute(COPY_FROM);
      if (!source) {
        image.remove();
        continue;
      }
      const id = crypto.randomUUID();
      this.found.set(id, source);
      image.setAttribute('src', toImageSource(id));
    }
    return body.innerHTML;
  }

  /** Before they are drawn, so that nobody asks the store for a file it can't have yet. */
  send({ content }: Slice): void {
    if (!this.found.size) return;
    content.descendants(({ attrs }) => {
      const id = toImageId(attrs['src']);
      const source = id && this.found.get(id);
      if (source) this.add(source, id);
    });
    this.found.clear();
  }
}
