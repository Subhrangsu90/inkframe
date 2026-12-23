import type { Request, RequestHandler } from 'express';
import { randomUUID } from 'node:crypto';
import { log } from '../utils/logger';

const segments = (path: string): string[] => path.split('/').filter(Boolean);

/**
 * The pattern that matched, such as /v1/documents/:id. Express forgets where a
 * router was mounted once an error leaves it, so that part comes from the
 * address: everything before the pattern's own segments, which is fixed text.
 */
const routePattern = (req: Request): string | undefined => {
  const pattern: unknown = req.route?.path;
  if (typeof pattern !== 'string') return undefined;
  if (pattern.includes('*')) return pattern;

  const own = segments(pattern);
  const all = segments(req.originalUrl.split('?')[0] ?? '');
  return `/${[...all.slice(0, all.length - own.length), ...own].join('/')}`;
};

/** One line for each request, and an id that ties it to any error logged for it. */
const requestLog: RequestHandler = (req, res, next) => {
  const start = performance.now();
  const requestId = randomUUID();
  res.locals['requestId'] = requestId;
  res.set('X-Request-Id', requestId);

  res.once('close', () => {
    log.info('request', {
      requestId,
      method: req.method,
      route: routePattern(req),
      status: res.statusCode,
      ms: Math.round(performance.now() - start),
      aborted: res.writableFinished ? undefined : true,
    });
  });
  next();
};

export { requestLog };
