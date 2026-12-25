import { openEarly, openingOf } from './opening';

describe('opening a document', () => {
  let asked: string[];
  let answer: () => Response | Promise<Response>;

  beforeEach(() => {
    asked = [];
    answer = () => new Response(Uint8Array.of(1, 2));
    vi.stubGlobal('fetch', async (path: string, { method = 'GET' }: RequestInit = {}) => {
      asked.push(`${method} ${path.replace(/\d+$/, 'N')}`);
      return answer();
    });
  });
  afterEach(() => {
    // Forgets what a test asked for early.
    answer = () => new Response();
    openingOf('');
    vi.unstubAllGlobals();
  });

  const requests = (id: string) => [
    `POST /v1/documents/${id}/collab-token`,
    `GET /v1/documents/${id}/state?schemaVersion=N`,
  ];

  it('asks early only for a document, and uses the answers once', async () => {
    for (const path of ['/', '/docs', '/doc/', '/doc/a/b', '/signin']) openEarly(path);
    expect(asked).toEqual([]);

    openEarly('/doc/a');
    expect(asked).toEqual(requests('a'));
    const { token, stored } = openingOf('a');
    expect(asked).toHaveLength(2);
    expect((await token).ok).toBe(true);
    expect(await stored).toEqual(Uint8Array.of(1, 2));

    openingOf('a');
    expect(asked).toEqual([...requests('a'), ...requests('a')]);
  });

  it('never gives the answers for one document to another', () => {
    openEarly('/doc/a');
    openingOf('b');
    expect(asked).toEqual([...requests('a'), ...requests('b')]);
    openingOf('a');
    expect(asked).toHaveLength(6);
  });

  it('goes on without the stored text when it cannot be had', async () => {
    answer = () => Response.json({ code: 'not_upgraded', message: '' }, { status: 409 });
    expect(await openingOf('a').stored).toBeNull();
    answer = () => Promise.reject(new TypeError('Failed to fetch'));
    const { token, stored } = openingOf('a');
    await expect(token).rejects.toThrow(TypeError);
    expect(await stored).toBeNull();
  });
});
