import { sql } from 'drizzle-orm';
import { pgRole } from 'drizzle-orm/pg-core';

// Row-level security, shared by every *.tables.ts file (product plan, section 4.6).

/** The web process, for requests from one person. Created in infra/postgres/init.sql. */
const appRole = pgRole('inkframe_app').existing();

/** The collaboration write queue and the worker, which act for no single person. */
const systemRole = pgRole('inkframe_system').existing();

/**
 * The person set by `withUser`, or null. Null equals nothing, so a query that
 * runs without a person finds no rows. The subselect makes Postgres read the
 * setting once for each query instead of once for each row.
 */
const currentUserId = sql.raw(`(select nullif(current_setting('app.user_id', true), ''))`);

export { appRole, currentUserId, systemRole };
