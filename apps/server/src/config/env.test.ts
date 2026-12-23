import { describe, expect, it } from 'vitest';
import { loadConfig } from './env';

const required = {
  DATABASE_URL: 'postgres://inkframe_app:pw@localhost:5432/inkframe',
  DATABASE_SYSTEM_URL: 'postgres://inkframe_system:pw@localhost:5432/inkframe',
  VALKEY_URL: 'redis://localhost:6379',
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

  it('refuses a database address that is not Postgres', () => {
    expect(() => loadConfig({ ...required, DATABASE_URL: 'mysql://localhost/inkframe' })).toThrow(
      /DATABASE_URL/,
    );
  });
});
