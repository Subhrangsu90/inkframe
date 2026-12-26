import { createApp } from './app';
import { createDb } from './common/config/db';
import { createSendMail } from './common/config/email';
import { loadConfig } from './common/config/env';
import { createValkey } from './common/config/queue';
import { createStorage } from './common/config/storage';
import { createRequestLimits, noRequestLimits } from './common/middleware/limit.middleware';
import { captureConsole, log, logCrashes } from './common/utils/logger';
import { createJobQueue } from './common/utils/jobs';
import { createAuth } from './modules/auth/auth.service';
import { createMergeJob, createMergeRequests } from './modules/collab/collab.jobs';
import { createCollabLive } from './modules/collab/collab.live';
import { createCollabRepository } from './modules/collab/collab.repository';
import { createCollabService } from './modules/collab/collab.service';
import { createCollabTokens } from './modules/collab/collab.tokens';
import { createDocumentsService } from './modules/documents/documents.service';
import { createFoldersService } from './modules/folders/folders.service';
import { createImagesService } from './modules/images/images.service';

// Before the log takes over: a wrong setting is named on the console.
const config = loadConfig();
captureConsole();
logCrashes();

const { db, pool } = createDb(config.DATABASE_URL);
// The timeout lets the write queue try again when the database hangs.
const system = createDb(config.DATABASE_SYSTEM_URL, { timeoutMs: 5_000 });
const valkey = createValkey(config.VALKEY_URL, { failFast: true });

const auth = createAuth({ config, db, sendMail: createSendMail(config) });
const repository = createCollabRepository(system.db);
const onAccessChange = (documentId: string) => live.accessChanged(documentId);
const documents = createDocumentsService(db, { onAccessChange, loadUpdates: repository.load });
const folders = createFoldersService(db, { onAccessChange });
const storage = createStorage(config);
// The local bucket is made here. A hosted one is made once, by hand (docs/staging.md).
if (config.NODE_ENV !== 'production') {
  await storage?.prepare(config.APP_ORIGIN).catch((error: unknown) => {
    log.warn('file storage is not ready, images will not work', { error });
  });
}
const images = createImagesService({ db, documents, storage });
const collab = createCollabService({
  documents,
  tokens: createCollabTokens(valkey),
  repository,
});
const mergeQueue = createJobQueue(createMergeJob(repository), valkey);
const merges = createMergeRequests(mergeQueue);
const live = createCollabLive({
  appOrigin: config.APP_ORIGIN,
  service: collab,
  repository,
  onStored: merges.request,
});

const app = createApp({
  appOrigin: config.APP_ORIGIN,
  originSecret: config.ORIGIN_SECRET,
  auth,
  documents,
  folders,
  collab,
  images,
  limits: config.REQUEST_LIMITS === 'on' ? createRequestLimits(valkey) : noRequestLimits,
});
const server = app.listen(config.PORT, (error) => {
  if (error) throw error;
  log.info('web started', { port: config.PORT });
});
live.attach(server);

// Stop taking requests, finish the ones in flight, and store every edit that
// still waits (product plan, 4.4).
const shutDown = async (signal: NodeJS.Signals): Promise<void> => {
  log.info('web shutting down', { signal });
  const answered = new Promise((resolve) => server.close(resolve));
  await live.close();
  await answered;
  // What was not asked for yet is found by the worker.
  merges.close();
  valkey.disconnect();
  await Promise.all([pool.end(), system.pool.end()]);
  process.exit(0);
};
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
