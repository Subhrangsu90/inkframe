/**
 * Gives the real clock back after a test that used `vi.useFakeTimers()`. Tests
 * don't do that themselves: jsdom draws all frames with one timer. When that
 * timer started on the fake clock and is thrown away with it, no test after it
 * gets a frame, also in other files, because they share one jsdom.
 */
afterEach(() => {
  if (!vi.isFakeTimers()) return;
  vi.runOnlyPendingTimers();
  vi.useRealTimers();
});
