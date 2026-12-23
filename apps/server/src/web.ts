import { createApp } from './app';
import { createDb } from './common/config/db';
import { createSendMail } from './common/config/email';
import { loadConfig } from './common/config/env';
import { createAuth } from './modules/auth/auth.service';

const config = loadConfig();
const { db, pool } = createDb(config.DATABASE_URL);
const auth = createAuth({ config, db, sendMail: createSendMail(config) });
const server = createApp({ appOrigin: config.APP_ORIGIN, auth, db }).listen(
  config.PORT,
  (error) => {
    if (error) throw error;
    console.log(`web listening on http://localhost:${config.PORT}`);
  },
);

// Stop taking requests and finish the ones in flight. Once collaboration
// ships, every write queue is emptied here first (product plan, 4.4).
function shutDown(signal: NodeJS.Signals): void {
  console.log(`web received ${signal}, shutting down`);
  server.close(async () => {
    await pool.end();
    process.exit(0);
  });
}
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
