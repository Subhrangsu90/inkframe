// Prepares an empty hosted Postgres, as infra/postgres/init.sql does locally.
// Reads DATABASE_ADMIN_URL from .env.staging and adds the other settings to that
// file, with new passwords and secrets. See docs/staging.md.
import { appendFileSync } from 'node:fs';
import { randomBytes } from 'node:crypto';
import { Client } from 'pg';

const DATABASE = 'inkframe';
const ROLES = ['inkframe_owner', 'inkframe_app', 'inkframe_system'] as const;
type Role = (typeof ROLES)[number];

const adminUrl = process.env['DATABASE_ADMIN_URL'];
if (!adminUrl) throw new Error('DATABASE_ADMIN_URL is not set in apps/server/.env.staging.');
const admin = new URL(adminUrl);
// Neon offers its connection pool by default. Setting up needs a direct connection.
admin.hostname = admin.hostname.replace('-pooler.', '.');
const isLocal = ['localhost', '127.0.0.1'].includes(admin.hostname);
admin.search = isLocal ? '' : '?sslmode=verify-full';

const newSecret = (): string => randomBytes(32).toString('base64url');
const passwords = Object.fromEntries(ROLES.map((role) => [role, newSecret()])) as Record<
  Role,
  string
>;
const urlFor = (role: Role): string => {
  const url = new URL(admin);
  url.username = role;
  url.password = passwords[role];
  url.pathname = `/${DATABASE}`;
  return url.href;
};

const run = async (url: string, work: (client: Client) => Promise<void>): Promise<void> => {
  const client = new Client({ connectionString: url });
  await client.connect();
  try {
    await work(client);
  } finally {
    await client.end();
  }
};

await run(admin.href, async (client) => {
  const { rows } = await client.query(
    `select rolname as name from pg_roles where rolname = any($1)
     union all select datname from pg_database where datname = $2`,
    [ROLES, DATABASE],
  );
  if (rows.length > 0) {
    const names = rows.map((row: { name: string }) => row.name).join(', ');
    throw new Error(`Already there: ${names}. Nothing was changed.`);
  }
  // Made with SQL on purpose: roles made in Neon's console may bypass row-level security.
  for (const role of ROLES) {
    await client.query(
      `create role ${role} login password ${client.escapeLiteral(passwords[role])}`,
    );
  }
  await client.query('grant inkframe_owner to current_user');
  await client.query(`create database ${DATABASE} owner inkframe_owner`);
  await client.query('revoke inkframe_owner from current_user');
});

await run(urlFor('inkframe_owner'), async (client) => {
  await client.query('revoke all on schema public from public');
  await client.query('grant usage on schema public to inkframe_app, inkframe_system');
});

for (const role of ['inkframe_app', 'inkframe_system'] as const) {
  await run(urlFor(role), async (client) => {
    const { rows } = await client.query(
      `select rolsuper or rolbypassrls or rolcreaterole or rolcreatedb
         or exists (select from pg_auth_members where member = oid) as strong
       from pg_roles where rolname = current_user`,
    );
    if (rows[0]?.strong !== false) throw new Error(`${role} has more rights than it should.`);
  });
}

appendFileSync(
  '.env.staging',
  [
    '',
    '# Written by db:create. Copy these to the hosts (docs/staging.md).',
    `DATABASE_URL=${urlFor('inkframe_app')}`,
    `DATABASE_SYSTEM_URL=${urlFor('inkframe_system')}`,
    `DATABASE_OWNER_URL=${urlFor('inkframe_owner')}`,
    `AUTH_SECRET=${newSecret()}`,
    `ORIGIN_SECRET=${newSecret()}`,
    '',
  ].join('\n'),
);
console.log('The database is ready. Its settings are in apps/server/.env.staging.');
