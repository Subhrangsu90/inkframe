import { test as teardown } from '@playwright/test';
import { Client } from 'pg';
import { EMAIL_DOMAIN, ownerUrl } from '../settings';

teardown('delete the test accounts and their documents', async () => {
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const mine = [`%@${EMAIL_DOMAIN}`];
    await client.query(
      'delete from documents where owner_id in (select id from "user" where email like $1)',
      mine,
    );
    await client.query('delete from "user" where email like $1', mine);
  } finally {
    await client.end();
  }
});
