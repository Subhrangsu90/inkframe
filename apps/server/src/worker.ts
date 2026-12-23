import { sql } from 'drizzle-orm';
import { loadConfig } from './common/config/env';
import { createDb } from './common/config/db';
import { createValkey } from './common/config/queue';

// The worker runs background jobs from the BullMQ queue on Valkey. The first
// job, merging document updates, arrives in step 5 of the plan's order for the
// first weeks. Until then it checks its configuration and connections, then exits.
const config = loadConfig();
const valkey = createValkey(config.VALKEY_URL);
const { db, pool } = createDb(config.DATABASE_SYSTEM_URL, { max: 5 });

try {
  await valkey.ping();
  await db.execute(sql`select 1`);
  console.log('worker: connected to Postgres and Valkey; no jobs are registered yet');
} finally {
  await Promise.all([valkey.quit(), pool.end()]);
}
