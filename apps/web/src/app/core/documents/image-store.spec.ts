import { createImageStore } from './image-store';

const ID = '0190f3a1-7d1c-4b6e-8a52-3f5c9d2e4b10';

describe('the image store', () => {
  let calls: { path: string; body: unknown }[];
  let answers: Record<string, () => Response>;
  let puts: { url: string; headers: Record<string, string>; body: unknown }[];
  let status: number;
  const refuse = (status: number, code: string) => () =>
    Response.json({ code, message: 'No.' }, { status });
  const store = createImageStore('doc');
  const file = new Blob(['abc'], { type: 'image/png' });
  const upload = (onProgress = vi.fn(), signal = new AbortController().signal) =>
    store.upload(ID, file, { onProgress, signal });

  beforeEach(() => {
    calls = [];
    puts = [];
    status = 200;
    const address = { url: 'https://storage.test/key', headers: { 'content-type': 'image/png' } };
    answers = {
      '/v1/documents/doc/images': () => Response.json(address),
      [`/v1/images/${ID}/uploaded`]: () => Response.json({ id: ID, uploaded: true }),
      '/v1/documents/doc/images/copy': () => Response.json({ id: ID, uploaded: true }),
      [`/v1/images/${ID}`]: () => Response.json({ id: ID, uploaded: true }),
    };
    vi.stubGlobal('fetch', async (path: string, { body }: RequestInit = {}) => {
      calls.push({ path, body: body && JSON.parse(body as string) });
      return answers[path]();
    });
    vi.stubGlobal(
      'XMLHttpRequest',
      class extends EventTarget {
        readonly upload = new EventTarget();
        readonly put = { url: '', headers: {} as Record<string, string>, body: null as unknown };
        status = 0;
        open(_method: string, url: string) {
          this.put.url = url;
        }
        setRequestHeader(name: string, value: string) {
          this.put.headers[name] = value;
        }
        abort() {
          this.dispatchEvent(new Event('abort'));
        }
        send(body: unknown) {
          puts.push({ ...this.put, body });
          if (status < 0) return;
          const progress = new ProgressEvent('progress', { loaded: 1, total: 4 });
          this.upload.dispatchEvent(progress);
          this.status = status;
          this.dispatchEvent(new Event(status ? 'load' : 'error'));
        }
      },
    );
  });
  afterEach(() => vi.unstubAllGlobals());

  it('sends the file straight to the storage, and then tells the server', async () => {
    const onProgress = vi.fn();
    await upload(onProgress);
    expect(calls).toEqual([
      { path: '/v1/documents/doc/images', body: { id: ID, type: 'image/png', size: 3 } },
      { path: `/v1/images/${ID}/uploaded`, body: undefined },
    ]);
    const headers = { 'content-type': 'image/png' };
    expect(puts).toEqual([{ url: 'https://storage.test/key', headers, body: file }]);
    expect(onProgress).toHaveBeenCalledWith(0.25);
  });

  it('goes on when an earlier try had arrived', async () => {
    status = 412;
    await upload();
    expect(calls).toHaveLength(2);
    answers['/v1/documents/doc/images'] = refuse(409, 'already_uploaded');
    await upload();
    expect(puts).toHaveLength(1);
  });

  it('says what went wrong', async () => {
    for (const next of [0, 403, 500]) {
      status = next;
      await expect(upload()).rejects.toMatchObject({ problem: 'failed' });
    }
    expect(calls).toHaveLength(3);
    status = 200;
    answers[`/v1/images/${ID}/uploaded`] = refuse(400, 'not_an_image');
    await expect(upload()).rejects.toMatchObject({ problem: 'wrong_type' });
    answers['/v1/documents/doc/images/copy'] = refuse(400, 'not_reachable');
    const { signal } = new AbortController();
    const copy = store.copy(ID, 'https://example.com/a.png', { signal });
    await expect(copy).rejects.toMatchObject({ problem: 'not_reachable' });
  });

  it('says which images of other documents this one keeps too', async () => {
    const path = '/v1/documents/doc/images/link';
    const other = '0190f3a1-7d1c-4b6e-8a52-3f5c9d2e4b11';
    answers[path] = () => Response.json({ imageIds: [ID] });
    expect(await store.link([ID, other])).toEqual([ID]);
    expect(calls).toEqual([{ path, body: { imageIds: [ID, other] } }]);
    answers[path] = refuse(404, 'not_found');
    expect(await store.link([ID])).toEqual([]);
    answers[path] = refuse(503, 'unavailable');
    await expect(store.link([ID])).rejects.toThrow();
  });

  it('stops when the editor closes', async () => {
    status = -1;
    const stop = new AbortController();
    const sent = upload(vi.fn(), stop.signal);
    await vi.waitFor(() => expect(puts).toHaveLength(1));
    stop.abort();
    await expect(sent).rejects.toMatchObject({ problem: 'failed' });
  });

  it('knows whether a file is there, and when nobody can say', async () => {
    expect(await store.isReady(ID)).toBe(true);
    answers[`/v1/images/${ID}`] = refuse(404, 'not_found');
    expect(await store.isReady(ID)).toBe(false);
    answers[`/v1/images/${ID}`] = refuse(503, 'unavailable');
    await expect(store.isReady(ID)).rejects.toThrow();
  });
});
