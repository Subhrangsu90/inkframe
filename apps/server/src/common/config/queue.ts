import { Redis } from 'ioredis';
import { log } from '../utils/logger';

/**
 * A Valkey connection for BullMQ. `maxRetriesPerRequest: null` is required by
 * BullMQ workers, so a blocked command waits for Valkey instead of failing.
 *
 * Edits never wait in Valkey: they are stored in Postgres first, and a job only
 * carries ids and storage keys, never document content (product plan, 4.4 and 9.3).
 */
const createValkey = (url: string): Redis => {
  const valkey = new Redis(url, { maxRetriesPerRequest: null });
  // It reconnects by itself every few seconds, so only the first failure is logged.
  let down = false;
  valkey.on('error', (error) => {
    if (!down) log.warn('valkey connection lost, trying again', { error });
    down = true;
  });
  valkey.on('ready', () => {
    if (down) log.info('valkey connection is back');
    down = false;
  });
  return valkey;
};

export { createValkey };
