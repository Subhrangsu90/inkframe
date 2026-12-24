import { sql } from 'drizzle-orm';
import type { Pool } from 'pg';
import { afterAll, describe, expect, it } from 'vitest';
import { serviceUrl } from '../../test/services';
import { createDb, withUser, type Db } from './db';

const roles = {
  inkframe_app: serviceUrl('DATABASE_URL'),
  inkframe_system: serviceUrl('DATABASE_SYSTEM_URL'),
};

for (const [role, url] of Object.entries(roles)) {
  describe.runIf(url)(`the ${role} role`, () => {
    let db: Db;
    let pool: Pool;
    if (url) ({ db, pool } = createDb(url, { max: 2 }));
    afterAll(() => pool?.end());

    it('is the role the server connects as', async () => {
      const { rows } = await db.execute<{ user: string }>(sql`select current_user as user`);
      expect(rows[0]?.user).toBe(role);
    });

    it('cannot bypass row-level security and is not a superuser', async () => {
      const { rows } = await db.execute<{ bypass: boolean; superuser: boolean }>(
        sql`select rolbypassrls as bypass, rolsuper as superuser from pg_roles where rolname = current_user`,
      );
      expect(rows[0]).toEqual({ bypass: false, superuser: false });
    });

    it('belongs to no other role, so it cannot switch to a stronger one', async () => {
      const { rows } = await db.execute(
        sql`select roleid::regrole from pg_auth_members where member = current_user::regrole`,
      );
      expect(rows).toEqual([]);
    });

    it('cannot create tables, so it can never own one', async () => {
      const error = await db.execute(sql`create table not_allowed (id int)`).catch((e) => e);
      // Drizzle wraps the Postgres error; 42501 is insufficient_privilege.
      expect(error?.cause?.code).toBe('42501');
    });
  });
}

describe.runIf(roles.inkframe_app)('withUser', () => {
  let db: Db;
  let pool: Pool;
  if (roles.inkframe_app) ({ db, pool } = createDb(roles.inkframe_app, { max: 1 }));
  afterAll(() => pool?.end());

  it('sets app.user_id for the transaction only', async () => {
    const userId = '0b9d4c38-6c0e-4c8e-9a51-1f2d3e4f5a6b';
    const inside = await withUser(db, userId, async (tx) => {
      const { rows } = await tx.execute<{ id: string }>(
        sql`select current_setting('app.user_id', true) as id`,
      );
      return rows[0]?.id;
    });
    expect(inside).toBe(userId);

    // The pool has one connection, so this runs on the same one.
    const { rows } = await db.execute<{ id: string | null }>(
      sql`select current_setting('app.user_id', true) as id`,
    );
    expect(rows[0]?.id || null).toBeNull();
  });
});
