import type { MigrationErrorCode, ValidationErrorCode } from '@inkframe-ui/model';
/**
 * Logs never hold document content, emails, tokens or other things people typed
 * (product plan, section 9.3). So a line is a fixed text plus the fields below,
 * and of an error only its type, codes and stack position are written. Error
 * messages are left out: a failed query quotes its values, and a parser quotes
 * its input. They are shown only when NODE_ENV is set to `development`.
 */
interface LogFields {
  requestId?: string;
  method?: string;
  /** The pattern, such as /v1/documents/:id. Never the address: it can hold a token. */
  route?: string;
  status?: number;
  ms?: number;
  /** The client left before the answer was complete. */
  aborted?: boolean;
  documentId?: string;
  job?: string;
  jobId?: string;
  attempt?: number;
  /** Why a document is not valid. */
  reason?: ValidationErrorCode | MigrationErrorCode;
  signal?: string;
  port?: number;
  error?: unknown;
}

type Level = 'info' | 'warn' | 'error';

/**
 * Accepts only a text written in the code, so no value can be mixed into it. An
 * empty object fits a record of open-ended keys, but not one of known keys.
 */
type FixedText<T extends string> = Record<never, true> extends Record<T, true> ? never : T;

interface ErrorSummary {
  type: string;
  message?: string;
  code?: string;
  table?: string;
  column?: string;
  constraint?: string;
  stack?: string[];
  cause?: ErrorSummary;
}

const isDevelopment = () => process.env['NODE_ENV'] === 'development';

/** A name from code or a database, never free text. */
const identifier = (value: unknown): string | undefined =>
  typeof value === 'string' && /^[\w$.-]{1,80}$/.test(value) ? value : undefined;

/** Only the "at ..." lines. The stack starts with the message, so that is cut off first. */
const stackLines = ({ stack, message }: Error): string[] | undefined => {
  if (typeof stack !== 'string') return undefined;
  const start = stack.indexOf(message);
  if (start === -1) return undefined;
  const lines = stack.slice(start + message.length).split('\n');
  return lines
    .map((line) => line.trim())
    .filter((line) => line.startsWith('at '))
    .slice(0, 12);
};

const summarizeError = (error: unknown, depth = 0): ErrorSummary => {
  if (!(error instanceof Error)) return { type: typeof error };
  const { code, table, column, constraint, cause } = error as Error & Record<string, unknown>;
  const name = error.name === 'Error' ? error.constructor.name : error.name;
  return {
    type: identifier(name) ?? 'Error',
    message: isDevelopment() ? error.message : undefined,
    code: identifier(code),
    table: identifier(table),
    column: identifier(column),
    constraint: identifier(constraint),
    stack: stackLines(error),
    cause: cause !== undefined && depth < 3 ? summarizeError(cause, depth + 1) : undefined,
  };
};

/** Where lines go. Separate so that tests can read them; test runs print none. */
const output = {
  write: (line: string): void => {
    if (process.env['NODE_ENV'] !== 'test') process.stdout.write(line);
  },
};

const formatForPeople = (
  level: Level,
  event: string,
  { error, ...fields }: Omit<LogFields, 'error'> & { error?: ErrorSummary },
): string => {
  const time = new Date().toTimeString().slice(0, 8);
  const pairs = Object.entries(fields)
    .filter(([, value]) => value !== undefined)
    .map(([key, value]) => ` ${key}=${value}`);
  let text = `${time} ${level.toUpperCase().padEnd(5)} ${event}${pairs.join('')}\n`;
  for (let e = error, label = ''; e; e = e.cause, label = 'caused by ') {
    text += `  ${label}${e.type}${e.code ? ` ${e.code}` : ''}: ${e.message ?? ''}\n`;
    text += (e.stack ?? []).map((line) => `    ${line}\n`).join('');
  }
  return text;
};

const write = (level: Level, event: string, fields: LogFields = {}): void => {
  const safe = {
    ...fields,
    error: fields.error === undefined ? undefined : summarizeError(fields.error),
  };
  output.write(
    isDevelopment()
      ? formatForPeople(level, event, safe)
      : `${JSON.stringify({ time: new Date().toISOString(), level, event, ...safe })}\n`,
  );
};

const log = {
  info: <T extends string>(event: FixedText<T>, fields?: LogFields) => write('info', event, fields),
  warn: <T extends string>(event: FixedText<T>, fields?: LogFields) => write('warn', event, fields),
  error: <T extends string>(event: FixedText<T>, fields?: LogFields) =>
    write('error', event, fields),
};

/**
 * Libraries write to the console, and their texts can hold an email address or
 * a query's values. This sends them through the log, which keeps only where the
 * line came from. In development the text itself is shown too.
 */
const captureConsole = (): void => {
  const capture =
    (level: Level) =>
    (...values: unknown[]): void => {
      const text = values.filter((value) => typeof value === 'string').join(' ');
      const error = values.find((value) => value instanceof Error) ?? new Error(text);
      if (!values.includes(error)) (error as Error).name = 'ConsoleMessage';
      write(level, 'console message', { error });
    };
  Object.assign(console, {
    debug: capture('info'),
    log: capture('info'),
    info: capture('info'),
    warn: capture('warn'),
    error: capture('error'),
  });
};

/** Node prints an uncaught error with its message. This logs it safely, then stops. */
const logCrashes = (): void => {
  process.on('uncaughtException', (error) => {
    write('error', 'process crashed', { error });
    // Leaves a moment for the line to be written.
    setTimeout(() => process.exit(1), 100);
  });
};

export { captureConsole, log, logCrashes, output };
export type { LogFields };
