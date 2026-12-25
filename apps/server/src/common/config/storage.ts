import { AwsClient } from 'aws4fetch';
import type { Config } from './env';

/** For one call from here to the storage. */
const TIMEOUT_MS = 10_000;
/** How long an address works. An upload only has to begin in this time. */
const UPLOAD_SECONDS = 600;
const DOWNLOAD_SECONDS = 300;

type StorageConfig = Pick<
  Config,
  'STORAGE_URL' | 'STORAGE_REGION' | 'STORAGE_ACCESS_KEY_ID' | 'STORAGE_SECRET_ACCESS_KEY'
>;

/** What to send with a `PUT` to `url`. Any other header, size or type is refused. */
interface UploadAddress {
  url: string;
  headers: Record<string, string>;
}

/**
 * A private bucket that speaks the S3 API (decision 0003). Browsers send and get
 * files directly, with addresses that are signed here and work for minutes.
 */
interface Storage {
  uploadAddress(key: string, file: { type: string; size: number }): Promise<UploadAddress>;
  downloadAddress(key: string, type: string): Promise<string>;
  /** The first bytes of a file and its whole size, or null when there is no file. */
  readStart(key: string, length: number): Promise<{ start: Uint8Array; size: number } | null>;
  put(key: string, file: Uint8Array<ArrayBuffer>, type: string): Promise<void>;
  remove(key: string): Promise<void>;
  /** For development: makes the bucket, and lets the app's pages send files to it. */
  prepare(appOrigin: string): Promise<void>;
}

/** Undefined when no storage is set up. */
const createStorage = (config: StorageConfig): Storage | undefined => {
  const { STORAGE_URL, STORAGE_REGION, STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY } = config;
  if (!STORAGE_URL || !STORAGE_ACCESS_KEY_ID || !STORAGE_SECRET_ACCESS_KEY) return undefined;
  const bucket = STORAGE_URL.replace(/\/$/, '');
  const client = new AwsClient({
    accessKeyId: STORAGE_ACCESS_KEY_ID,
    secretAccessKey: STORAGE_SECRET_ACCESS_KEY,
    service: 's3',
    region: STORAGE_REGION,
    retries: 1,
  });

  const call = async (path: string, init: RequestInit, allowed: readonly number[] = []) => {
    const response = await client.fetch(bucket + path, {
      ...init,
      signal: AbortSignal.timeout(TIMEOUT_MS),
    });
    if (!response.ok && !allowed.includes(response.status)) {
      await response.body?.cancel();
      // Without the address: it is in the log.
      throw new Error(`storage answered ${response.status} to ${init.method ?? 'GET'}`);
    }
    return response;
  };

  /** Values may not have spaces in them: not every storage reads those the same way. */
  const sign = async (
    key: string,
    seconds: number,
    {
      method,
      headers,
      query = {},
    }: { method: string; headers?: Record<string, string>; query?: Record<string, string> },
  ): Promise<string> => {
    const url = new URL(`${bucket}/${key}`);
    url.searchParams.set('X-Amz-Expires', String(seconds));
    for (const [name, value] of Object.entries(query)) url.searchParams.set(name, value);
    // All headers, because the size is one that would be left out.
    const signed = await client.sign(url, {
      method,
      headers,
      aws: { signQuery: true, allHeaders: true },
    });
    return signed.url;
  };

  return {
    uploadAddress: async (key, { type, size }) => {
      // A file that is there is never replaced, so a checked image stays as it is.
      const headers = { 'content-type': type, 'if-none-match': '*' };
      const url = await sign(key, UPLOAD_SECONDS, {
        method: 'PUT',
        headers: { ...headers, 'content-length': String(size) },
      });
      return { url, headers };
    },

    downloadAddress: (key, type) =>
      sign(key, DOWNLOAD_SECONDS, {
        method: 'GET',
        query: {
          // The type that was found in the file, not the one the sender named.
          'response-content-type': type,
          'response-content-disposition': 'inline',
          // Browsers keep no copy of what people put in documents.
          'response-cache-control': 'no-store',
        },
      }),

    readStart: async (key, length) => {
      const response = await call(
        `/${key}`,
        { headers: { range: `bytes=0-${length - 1}` } },
        [404],
      );
      if (response.status === 404) {
        await response.body?.cancel();
        return null;
      }
      const start = new Uint8Array(await response.arrayBuffer());
      const total = response.headers.get('content-range')?.split('/')[1];
      return { start, size: total ? Number(total) : start.length };
    },

    put: async (key, body, type) => {
      await call(`/${key}`, { method: 'PUT', body, headers: { 'content-type': type } });
    },

    remove: async (key) => {
      await call(`/${key}`, { method: 'DELETE' }, [404]);
    },

    prepare: async (appOrigin) => {
      // 409: it is there already.
      await call('', { method: 'PUT' }, [409]);
      const rule = `<AllowedOrigin>${appOrigin}</AllowedOrigin><AllowedMethod>PUT</AllowedMethod><AllowedHeader>*</AllowedHeader>`;
      await call('?cors', {
        method: 'PUT',
        headers: { 'content-type': 'application/xml' },
        body: `<CORSConfiguration><CORSRule>${rule}</CORSRule></CORSConfiguration>`,
      });
    },
  };
};

export { createStorage };
export type { Storage, UploadAddress };
