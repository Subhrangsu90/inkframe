import { z } from 'zod';

/** In .env.example, so everyone knows it. Refused in production. */
const DEV_AUTH_SECRET = 'inkframe-development-secret-not-for-production';

const Env = z
  .object({
    NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
    PORT: z.coerce.number().int().min(1).max(65535).default(3000),
    /** The web app's origin. The browser reaches the server through it too. */
    APP_ORIGIN: z.url().default('http://localhost:4200'),
    /** Postgres as `inkframe_app`: requests from one person (product plan, 4.6). */
    DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** Postgres as `inkframe_system`: the collaboration write queue and the worker. */
    DATABASE_SYSTEM_URL: z.url({ protocol: /^postgres(ql)?$/ }),
    /** Valkey, which holds the background job queue. */
    VALKEY_URL: z.url({ protocol: /^rediss?$/ }),
    /** Signs session cookies and email links. Changing it signs everyone out. */
    AUTH_SECRET: z.string().min(32),
    /**
     * Shared with the app's host, which adds it to every request it passes on.
     * Without it, anyone could pretend to be at another address.
     */
    ORIGIN_SECRET: z.string().min(32).optional(),
    /** The mail server. */
    SMTP_URL: z.url({ protocol: /^smtps?$/ }),
    MAIL_FROM: z.string().min(1),
    /** Signing in with Google. Without both, or with both empty, that button answers that it isn't set up. */
    GOOGLE_CLIENT_ID: z.string().optional(),
    GOOGLE_CLIENT_SECRET: z.string().optional(),
    /**
     * The address of the private bucket for files, with the bucket in it. Without
     * these three, everything works except images.
     */
    STORAGE_URL: z.url({ protocol: /^https?$/ }).optional(),
    STORAGE_REGION: z.string().min(1).default('us-east-1'),
    STORAGE_ACCESS_KEY_ID: z.string().min(1).optional(),
    STORAGE_SECRET_ACCESS_KEY: z.string().min(1).optional(),
    /** Off only for the browser tests, which do in a minute what a person does in a day. */
    REQUEST_LIMITS: z.enum(['on', 'off']).default('on'),
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.REQUEST_LIMITS === 'on', {
    path: ['REQUEST_LIMITS'],
    error: 'Must be on in production',
  })
  .refine(
    ({ STORAGE_URL, STORAGE_ACCESS_KEY_ID, STORAGE_SECRET_ACCESS_KEY }) =>
      !STORAGE_URL === !STORAGE_ACCESS_KEY_ID && !STORAGE_URL === !STORAGE_SECRET_ACCESS_KEY,
    {
      path: ['STORAGE_URL'],
      error:
        'STORAGE_URL, STORAGE_ACCESS_KEY_ID and STORAGE_SECRET_ACCESS_KEY belong together: set all or none',
    },
  )
  .refine((env) => env.NODE_ENV !== 'production' || !env.STORAGE_URL?.startsWith('http:'), {
    path: ['STORAGE_URL'],
    error: 'Must be https in production',
  })
  .refine((env) => !env.GOOGLE_CLIENT_ID === !env.GOOGLE_CLIENT_SECRET, {
    path: ['GOOGLE_CLIENT_SECRET'],
    error: 'GOOGLE_CLIENT_ID and GOOGLE_CLIENT_SECRET belong together: set both or neither',
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.AUTH_SECRET !== DEV_AUTH_SECRET, {
    path: ['AUTH_SECRET'],
    error: 'The development secret may not be used in production',
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.ORIGIN_SECRET !== undefined, {
    path: ['ORIGIN_SECRET'],
    error: 'Required in production, so that limits see the real address of each person',
  })
  .refine((env) => env.NODE_ENV !== 'production' || env.APP_ORIGIN.startsWith('https://'), {
    path: ['APP_ORIGIN'],
    error: 'Must be https in production, so that cookies are Secure',
  });

type Config = z.infer<typeof Env>;

/** Reads and checks the environment once at start. A bad value stops the process. */
const loadConfig = (env: NodeJS.ProcessEnv = process.env): Config => {
  const result = Env.safeParse(env);
  if (!result.success) {
    throw new Error(`Invalid environment:\n${z.prettifyError(result.error)}`);
  }
  return result.data;
};

export { loadConfig };
export type { Config };
