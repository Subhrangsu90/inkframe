import { createApp } from './app';
import { loadConfig } from './common/config/env';

const config = loadConfig();
const server = createApp(config).listen(config.PORT, (error) => {
  if (error) throw error;
  console.log(`web listening on http://localhost:${config.PORT}`);
});

// Stop taking requests and finish the ones in flight. Once collaboration
// ships, every write queue is emptied here first (product plan, 4.4).
function shutDown(signal: NodeJS.Signals): void {
  console.log(`web received ${signal}, shutting down`);
  server.close(() => process.exit(0));
}
process.once('SIGTERM', shutDown);
process.once('SIGINT', shutDown);
