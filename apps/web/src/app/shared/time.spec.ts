import { timeAgo } from './time';

describe('timeAgo', () => {
  const now = new Date(2026, 11, 25, 14, 0);
  it.each([
    [new Date(2026, 11, 25, 14, 1), 'just now'],
    [new Date(2026, 11, 25, 13, 59, 30), 'just now'],
    [new Date(2026, 11, 25, 13, 55), '5 minutes ago'],
    [new Date(2026, 11, 25, 9, 0), '5 hours ago'],
    [new Date(2026, 11, 24, 23, 0), 'yesterday'],
    [new Date(2026, 11, 22, 8, 0), '3 days ago'],
    [new Date(2026, 11, 12), '12 December'],
    [new Date(2025, 11, 12), '12 December 2025'],
  ])('%s', (date, text) => expect(timeAgo(date.toISOString(), now)).toBe(text));
});
