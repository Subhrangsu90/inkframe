import type { Request, Response } from 'express';
import { promisify } from 'node:util';
import { gzip } from 'node:zlib';

const zip = promisify(gzip);

/** Below this, compressing gains nothing. */
const ZIP_FROM_BYTES = 1_000;

/**
 * Successful responses. The body is the data itself, typed with a schema from
 * `@nib0/contracts`: `ApiResponse.ok<HealthResponse>(res, { ... })`.
 */
class ApiResponse {
  static ok<T>(res: Response, data: T) {
    res.status(200).json(data);
  }

  static created<T>(res: Response, data: T) {
    res.status(201).json(data);
  }

  /** Data that isn't JSON, compressed on the way. */
  static async bytes(req: Request, res: Response, data: Uint8Array) {
    res.status(200).type('application/octet-stream').vary('Accept-Encoding');
    const isZipped = data.length >= ZIP_FROM_BYTES && req.acceptsEncodings('gzip') === 'gzip';
    if (isZipped) res.set('Content-Encoding', 'gzip');
    res.send(isZipped ? await zip(data) : Buffer.from(data));
  }

  static noContent(res: Response) {
    res.status(204).end();
  }
}

export default ApiResponse;
