import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { loadConfig } from './env';

const required = {
  DATABASE_URL: 'postgres://inkframe_app:pw@localhost:5432/inkframe',
  DATABASE_SYSTEM_URL: 'postgres://inkframe_system:pw@localhost:5432/inkframe',
  VALKEY_URL: 'redis://localhost:6379',
  AUTH_SECRET: 'a-secret-that-is-long-enough-to-pass',
  SMTP_URL: 'smtp://localhost:1025',
  MAIL_FROM: 'Inkframe <hello@inkframe.test>',
};

describe('loadConfig', () => {
  it('fills in development defaults', () => {
    expect(loadConfig(required)).toEqual({
      NODE_ENV: 'development',
      PORT: 3000,
      APP_ORIGIN: 'http://localhost:4200',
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

  it('refuses a short secret', () => {
    expect(() => loadConfig({ ...required, AUTH_SECRET: 'short' })).toThrow(/AUTH_SECRET/);
  });

  it('refuses the development secret, plain http and a missing origin secret in production', () => {
    const production = {
      ...required,
      NODE_ENV: 'production',
      APP_ORIGIN: 'https://inkframe.test',
      ORIGIN_SECRET: 'o'.repeat(32),
    };
    expect(loadConfig(production).NODE_ENV).toBe('production');
    const devSecret = /^AUTH_SECRET=(.*)$/m.exec(readFileSync('.env.example', 'utf8'))?.[1];
    expect(loadConfig({ ...required, AUTH_SECRET: devSecret }).AUTH_SECRET).toBe(devSecret);
    expect(() => loadConfig({ ...production, AUTH_SECRET: devSecret })).toThrow(/AUTH_SECRET/);
    expect(() => loadConfig({ ...production, APP_ORIGIN: 'http://inkframe.test' })).toThrow(
      /APP_ORIGIN/,
    );
    expect(() => loadConfig({ ...production, ORIGIN_SECRET: undefined })).toThrow(/ORIGIN_SECRET/);
  });

  it('refuses a database address that is not Postgres', () => {
    expect(() => loadConfig({ ...required, DATABASE_URL: 'mysql://localhost/inkframe' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
