import type { Redis } from 'ioredis';
import type { Request, RequestHandler } from 'express';
import ApiError from '../utils/api-error';
import { log } from '../utils/logger';

const MINUTE = 60;
const DAY = 24 * 60 * MINUTE;

interface Limit {
  /** Apart from every other limit. */
  name: string;
  max: number;
  /** `max` requests in this time. */
  seconds: number;
}

type Counter = Pick<Redis, 'status' | 'multi'>;

/**
 * Counts one person's requests in Valkey and refuses those over the limit, so it holds
 * for all servers together. While Valkey is down requests are let through, because
 * people must be able to go on working. Only behind `authenticate`.
 */
const createLimit = (
  valkey: Counter,
  { name, max, seconds }: Limit,
  /** Requests it is not for are not counted. */
  counts: (req: Request) => boolean = () => true,
): RequestHandler => {
  return async (req, res, next) => {
    if (!req.user) throw new Error('a limit needs a route behind authenticate');
    // Not connected: a command would wait some seconds before it fails.
    if (!counts(req) || valkey.status !== 'ready') return next();

    const now = Date.now() / 1000;
    const period = Math.floor(now / seconds);
    const key = `limit:${name}:${req.user.id}:${period}`;
    let count: unknown;
    try {
      const answers = await valkey.multi().incr(key).expire(key, seconds).exec();
      count = answers?.[0]?.[1];
    } catch (error) {
      log.warn('a request could not be counted', { error });
    }
    if (typeof count === 'number' && count > max) {
      res.set('Retry-After', String(Math.ceil((period + 1) * seconds - now)));
      throw ApiError.tooManyRequests();
    }
    next();
  };
};

const isChange = ({ method }: Request): boolean => method !== 'GET' && method !== 'HEAD';
const hasContent = ({ body }: Request): boolean =>
  (body as { content?: unknown } | undefined)?.content !== undefined;

/** What one person may ask for (docs/design/phase-2.md, section 3). */
const createRequestLimits = (valkey: Counter) => {
  const copiesInAMinute = createLimit(valkey, { name: 'copy-minute', max: 60, seconds: MINUTE });
  const copiesInADay = createLimit(valkey, { name: 'copy-day', max: 300, seconds: DAY });
  const contents = { name: 'content', max: 30, seconds: MINUTE };
  return {
    /** Every request that changes something. */
    changes: [createLimit(valkey, { name: 'change', max: 240, seconds: MINUTE }, isChange)],
    /** Documents that are created with content, which takes the server some work. */
    newContent: [createLimit(valkey, contents, hasContent)],
    /** Copies of a document. They count as documents with content. */
    duplicates: [createLimit(valkey, contents)],
    uploads: [createLimit(valkey, { name: 'upload', max: 60, seconds: MINUTE })],
    /** Images the server gets from the web. */
    imageCopies: [copiesInAMinute, copiesInADay],
  };
};

type RequestLimits = ReturnType<typeof createRequestLimits>;

/** For browser tests, which all use one account. */
const noRequestLimits: RequestLimits = {
  changes: [],
  newContent: [],
  duplicates: [],
  uploads: [],
  imageCopies: [],
};

export { createLimit, createRequestLimits, noRequestLimits };
export type { RequestLimits };
