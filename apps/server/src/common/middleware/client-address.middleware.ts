import type { RequestHandler } from 'express';
import { createHash, timingSafeEqual } from 'node:crypto';
import { isIP } from 'node:net';
import ApiError from '../utils/api-error';

/** Holds the visitor's address for the limits. Only this middleware sets it. */
const CLIENT_ADDRESS_HEADER = 'x-inkframe-client-address';
const ORIGIN_SECRET_HEADER = 'x-origin-secret';

const digest = (value: string): Buffer => createHash('sha256').update(value).digest();

/**
 * Finds the visitor's address. Every host on the way adds to `X-Forwarded-For`,
 * and anyone who calls this server directly can write what they like in it. So
 * with a secret, only requests that the app's own host passes on are answered,
 * and the first address is the one that host saw (docs/decisions/0007).
 */
const clientAddress = (originSecret?: string): RequestHandler => {
  const expected = originSecret === undefined ? undefined : digest(originSecret);
  return (req, _res, next) => {
    const secret = req.headers[ORIGIN_SECRET_HEADER];
    delete req.headers[ORIGIN_SECRET_HEADER];
    delete req.headers[CLIENT_ADDRESS_HEADER];
    if (!expected) {
      next();
      return;
    }
    if (typeof secret !== 'string' || !timingSafeEqual(digest(secret), expected)) {
      throw ApiError.forbidden('This request did not come through the app.', 'invalid_origin');
    }
    const [address = ''] = String(req.headers['x-forwarded-for'] ?? '').split(',');
    if (isIP(address.trim())) req.headers[CLIENT_ADDRESS_HEADER] = address.trim();
    next();
  };
};

export { CLIENT_ADDRESS_HEADER, clientAddress };
