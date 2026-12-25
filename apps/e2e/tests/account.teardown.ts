import { test as teardown } from '@playwright/test';
import { AwsClient } from 'aws4fetch';
import { Client } from 'pg';
import { EMAIL_DOMAIN, ownerUrl, storageKeys, storageUrl } from '../settings';

teardown('delete the test accounts and their documents', async () => {
  const client = new Client({ connectionString: ownerUrl });
  await client.connect();
  try {
    const mine = [`%@${EMAIL_DOMAIN}`];
    const { rows } = await client.query<{ storage_key: string }>(
      'delete from images where owner_id in (select id from "user" where email like $1) returning storage_key',
      mine,
    );
    const storage = new AwsClient({ ...storageKeys, service: 's3', region: 'us-east-1' });
    await Promise.all(
      rows.map(({ storage_key: key }) =>
        storage.fetch(`${storageUrl}/${key}`, { method: 'DELETE' }),
      ),
    );
    await client.query(
      'delete from documents where owner_id in (select id from "user" where email like $1)',
      mine,
    );
    await client.query('delete from "user" where email like $1', mine);
  } finally {
    await client.end();
  }
});
