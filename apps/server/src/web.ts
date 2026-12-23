import { createApp } from './app';
import { createDb } from './common/config/db';
import { createSendMail } from './common/config/email';
import { loadConfig } from './common/config/env';
import { captureConsole, log, logCrashes } from './common/utils/logger';
import { createAuth } from './modules/auth/auth.service';

// Before the log takes over: a wrong setting is named on the console.
const config = loadConfig();
captureConsole();
logCrashes();

const { db, pool } = createDb(config.DATABASE_URL);
const auth = createAuth({ config, db, sendMail: createSendMail(config) });
const server = createApp({ appOrigin: config.APP_ORIGIN, auth, db }).listen(
  config.PORT,
  (error) => {
    if (error) throw error;
    log.info('web started', { port: config.PORT });
  },
);

// Stop taking requests and finish the ones in flight. Once collaboration
// ships, every write queue is emptied here first (product plan, 4.4).
function shutDown(signal: NodeJS.Signals): void {
  log.info('web shutting down', { signal });
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
