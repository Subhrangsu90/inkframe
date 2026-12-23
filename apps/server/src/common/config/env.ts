import { z } from 'zod';

const Env = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  /** The web app's origin, allowed by CORS and origin checks. */
  APP_ORIGIN: z.url().default('http://localhost:4200'),
  /** Postgres as `inkframe_app`: requests from one person (product plan, 4.6). */
  DATABASE_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Postgres as `inkframe_system`: the collaboration write queue and the worker. */
  DATABASE_SYSTEM_URL: z.url({ protocol: /^postgres(ql)?$/ }),
  /** Valkey, which holds the background job queue. */
  VALKEY_URL: z.url({ protocol: /^rediss?$/ }),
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
