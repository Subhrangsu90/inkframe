import { Redis } from 'ioredis';

/**
 * A Valkey connection for BullMQ. `maxRetriesPerRequest: null` is required by
 * BullMQ workers, so a blocked command waits for Valkey instead of failing.
 *
 * Edits never wait in Valkey: they are stored in Postgres first, and a job only
 * carries ids and storage keys, never document content (product plan, 4.4 and 9.3).
 */
const createValkey = (url: string): Redis => new Redis(url, { maxRetriesPerRequest: null });

export { createValkey };
