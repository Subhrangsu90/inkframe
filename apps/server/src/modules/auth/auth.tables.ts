import { sql } from 'drizzle-orm';
import { boolean, index, pgPolicy, pgTable, text, timestamp } from 'drizzle-orm/pg-core';
import { appRole } from '../../common/config/rls';

// The tables Better Auth needs, under the names it expects. It decides who may
// see a row: signing in has to find a user by email and a session by its token,
// before anyone is known. So `inkframe_app` can reach every row here, unlike in
// other tables, and only this module may query them. `inkframe_system` can't.
const openToApp = (table: string) =>
  pgPolicy(`${table}_app`, { for: 'all', to: appRole, using: sql`true`, withCheck: sql`true` });

const createdAt = timestamp({ withTimezone: true }).notNull().defaultNow();
const updatedAt = timestamp({ withTimezone: true }).notNull().defaultNow();

const user = pgTable(
  'user',
  {
    id: text().primaryKey(),
    name: text().notNull(),
    email: text().notNull().unique(),
    emailVerified: boolean().notNull().default(false),
    image: text(),
    createdAt,
    updatedAt,
  },
  () => [openToApp('user')],
);

const userId = () =>
  text()
    .notNull()
    .references(() => user.id, { onDelete: 'cascade' });

const session = pgTable(
  'session',
  {
    id: text().primaryKey(),
    userId: userId(),
    token: text().notNull().unique(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    ipAddress: text(),
    userAgent: text(),
    createdAt,
    updatedAt,
  },
  (table) => [index('session_user_idx').on(table.userId), openToApp('session')],
);

/** One way to sign in: a password or Google, later GitHub. The token columns stay empty. */
const account = pgTable(
  'account',
  {
    id: text().primaryKey(),
    userId: userId(),
    accountId: text().notNull(),
    providerId: text().notNull(),
    accessToken: text(),
    refreshToken: text(),
    idToken: text(),
    accessTokenExpiresAt: timestamp({ withTimezone: true }),
    refreshTokenExpiresAt: timestamp({ withTimezone: true }),
    scope: text(),
    /** A scrypt hash. */
    password: text(),
    createdAt,
    updatedAt,
  },
  (table) => [index('account_user_idx').on(table.userId), openToApp('account')],
);

const verification = pgTable(
  'verification',
  {
    id: text().primaryKey(),
    identifier: text().notNull(),
    value: text().notNull(),
    expiresAt: timestamp({ withTimezone: true }).notNull(),
    createdAt,
    updatedAt,
  },
  (table) => [index('verification_identifier_idx').on(table.identifier), openToApp('verification')],
);

export { account, session, user, verification };
