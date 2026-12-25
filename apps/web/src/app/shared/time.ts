const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const relative = new Intl.RelativeTimeFormat('en', { numeric: 'auto' });

const startOfDay = (date: Date) => new Date(date).setHours(0, 0, 0, 0);

/** Such as "5 minutes ago", "yesterday" and "12 December". */
export const timeAgo = (iso: string, now = new Date()): string => {
  const date = new Date(iso);
  const passed = now.getTime() - date.getTime();
  // Also when this computer's clock is behind the server's.
  if (passed < MINUTE) return 'just now';
  if (passed < HOUR) return relative.format(-Math.floor(passed / MINUTE), 'minute');
  // Rounded, because a day with a clock change isn't 24 hours long.
  const days = Math.round((startOfDay(now) - startOfDay(date)) / (24 * HOUR));
  if (days === 0) return relative.format(-Math.floor(passed / HOUR), 'hour');
  if (days < 7) return relative.format(-days, 'day');
  return date.toLocaleDateString('en-GB', {
    day: 'numeric',
    month: 'long',
    ...(date.getFullYear() !== now.getFullYear() && { year: 'numeric' }),
  });
};

export const fullTime = (iso: string): string =>
  new Date(iso).toLocaleString('en-GB', { dateStyle: 'full', timeStyle: 'short' });
