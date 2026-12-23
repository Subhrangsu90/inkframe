import { sql } from 'drizzle-orm';
import { drizzle, type NodePgDatabase } from 'drizzle-orm/node-postgres';
import { Pool } from 'pg';

export type Db = NodePgDatabase;
export type Tx = Parameters<Parameters<Db['transaction']>[0]>[0];

/** A Drizzle database over a connection pool. One for each role (product plan, 4.6). */
export function createDb(url: string, options: { max?: number } = {}): { db: Db; pool: Pool } {
  const pool = new Pool({ connectionString: url, max: options.max ?? 10 });
  const db = drizzle({ client: pool, casing: 'snake_case' });
  return { db, pool };
}

/**
 * Runs `work` in a transaction for one person. Row-level security policies read
 * `app.user_id`, which lasts only until the transaction ends (product plan, 4.6).
 */
export function withUser<T>(db: Db, userId: string, work: (tx: Tx) => Promise<T>): Promise<T> {
  return db.transaction(async (tx) => {
    await tx.execute(sql`select set_config('app.user_id', ${userId}, true)`);
    return work(tx);
  });
}
