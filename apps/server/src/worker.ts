import { sql } from 'drizzle-orm';
import { createDb } from './common/config/db';
import { loadConfig } from './common/config/env';
import { createValkey } from './common/config/queue';
import { createJobQueue, runJobs } from './common/utils/jobs';
import { captureConsole, log, logCrashes } from './common/utils/logger';
import { createMergeJob, createMergeSweep } from './modules/collab/collab.jobs';
import { createCollabRepository } from './modules/collab/collab.repository';

// Before the log takes over: a wrong setting is named on the console.
const config = loadConfig();
captureConsole();
logCrashes();

const valkey = createValkey(config.VALKEY_URL);
const { db, pool } = createDb(config.DATABASE_SYSTEM_URL, { max: 5, timeoutMs: 30_000 });
const repository = createCollabRepository(db);
const mergeJob = createMergeJob(repository);

// Stops here if the database can't be reached. Valkey may come later.
await db.execute(sql`select 1`);
/** Every kind of background job. */
const running = runJobs([mergeJob], valkey);
const mergeSweep = createMergeSweep(repository, createJobQueue(mergeJob, valkey));
void mergeSweep.run();
log.info('worker started');

// Takes no new jobs and finishes the ones in progress. A job that is cut off
// anyway goes back to the queue and runs again.
const shutDown = async (signal: NodeJS.Signals): Promise<void> => {
  log.info('worker shutting down', { signal });
  await mergeSweep.close();
  await running.close();
  valkey.disconnect();
  await pool.end();
  process.exit(0);
};
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
