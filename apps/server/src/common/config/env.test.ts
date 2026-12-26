import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './env';

const required = {
  DATABASE_URL: 'postgres://inkframe_app:pw@localhost:5432/inkframe',
  DATABASE_SYSTEM_URL: 'postgres://inkframe_system:pw@localhost:5432/inkframe',
  VALKEY_URL: 'redis://localhost:6379',
  AUTH_SECRET: 'a-secret-that-is-long-enough-to-pass',
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'nib0 <hello@nib0.test>',
};

describe('loadConfig', () => {
  it('fills in development defaults', () => {
    expect(loadConfig(required)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      APP_ORIGIN: 'http://localhost:4200',
      STORAGE_REGION: 'us-east-1',
      REQUEST_LIMITS: 'on',
      ...required,
    });
  });

  it('reads the port as a number', () => {
    expect(loadConfig({ ...required, PORT: '8080' }).PORT).toBe(8080);
  });

  it('refuses a bad value and names the variable', () => {
    expect(() => loadConfig({ ...required, PORT: 'eighty' })).toThrow(/PORT/);
    expect(() => loadConfig({ ...required, APP_ORIGIN: 'not a url' })).toThrow(/APP_ORIGIN/);
  });

  it('requires the database and Valkey addresses', () => {
    expect(() => loadConfig({})).toThrow(/DATABASE_URL[\s\S]*DATABASE_SYSTEM_URL[\s\S]*VALKEY_URL/);
  });

  it('takes the Google keys only as a pair', () => {
    const keys = { GOOGLE_CLIENT_ID: 'id', GOOGLE_CLIENT_SECRET: 'secret' };
    expect(loadConfig({ ...required, ...keys })).toMatchObject(keys);
    const empty = { GOOGLE_CLIENT_ID: '', GOOGLE_CLIENT_SECRET: '' };
    expect(loadConfig({ ...required, ...empty })).toMatchObject(empty);
    expect(() => loadConfig({ ...required, GOOGLE_CLIENT_ID: 'id' })).toThrow(/GOOGLE_CLIENT/);
    expect(() => loadConfig({ ...required, GOOGLE_CLIENT_SECRET: 's' })).toThrow(/GOOGLE_CLIENT/);
  });

  it('refuses a short secret', () => {
    expect(() => loadConfig({ ...required, AUTH_SECRET: 'short' })).toThrow(/AUTH_SECRET/);
  });

  it('refuses the development secret, plain http, a missing origin secret and no limits in production', () => {
    const production = {
      ...required,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://nib0.test',
      ORIGIN_SECRET: 'o'.repeat(32),
    };
    expect(loadConfig(production).NODE_ENV).toBe('production');
    const devSecret = /^AUTH_SECRET=(.*)$/m.exec(readFileSync('.env.example', 'utf8'))?.[1];
    expect(loadConfig({ ...required, AUTH_SECRET: devSecret }).AUTH_SECRET).toBe(devSecret);
    expect(() => loadConfig({ ...production, AUTH_SECRET: devSecret })).toThrow(/AUTH_SECRET/);
    expect(() => loadConfig({ ...production, APP_ORIGIN: 'http://nib0.test' })).toThrow(
      /APP_ORIGIN/,
    );
    expect(() => loadConfig({ ...production, ORIGIN_SECRET: undefined })).toThrow(/ORIGIN_SECRET/);
    expect(() => loadConfig({ ...production, REQUEST_LIMITS: 'off' })).toThrow(/REQUEST_LIMITS/);
  });

  it('refuses a database address that is not Postgres', () => {
    expect(() => loadConfig({ ...required, DATABASE_URL: 'mysql://localhost/inkframe' })).toThrow(
      /DATABASE_URL/,
    );
  });
});

describe('the storage settings', () => {
  const all = {
    STORAGE_URL: 'http://localhost:9000/inkframe',
    STORAGE_ACCESS_KEY_ID: 'key',
    STORAGE_SECRET_ACCESS_KEY: 'secret',
  };

  it('belong together', () => {
    expect(loadConfig({ ...required, ...all })).toMatchObject(all);
    for (const name of Object.keys(all)) {
      expect(() => loadConfig({ ...required, ...all, [name]: undefined })).toThrow(/STORAGE_URL/);
    }
  });

  it('need https in production', () => {
    const production = {
      ...required,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://nib0.test',
      ORIGIN_SECRET: 'a-secret-that-is-long-enough-to-pass',
    };
    expect(() => loadConfig({ ...production, ...all })).toThrow(/https/);
    const safe = { ...all, STORAGE_URL: 'https://files.nib0.test' };
    expect(loadConfig({ ...production, ...safe })).toMatchObject(safe);
  });
});
