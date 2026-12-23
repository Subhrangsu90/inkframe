import { migrate } from 'drizzle-orm/node-postgres/migrator';
import { createDb } from '../common/config/db';
import { serviceUrl } from './services';

/** Brings `inkframe_test` up to date once, before any test runs. */
const setup = async () => {
  const url = serviceUrl('DATABASE_OWNER_URL');
  if (!url) return;

  const { db, pool } = createDb(url, { max: 1 });
  try {
    await migrate(db, { migrationsFolder: './drizzle' });
  } finally {
    await pool.end();
  }
};

export default setup;
