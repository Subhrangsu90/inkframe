import { PATIENCE_MS, SaveTracker, type SaveStatus } from './save-tracker';

describe('SaveTracker', () => {
  let asked: number[];
  let shown: SaveStatus | undefined;
  let tracker: SaveTracker;
  beforeEach(() => {
    vi.useFakeTimers();
    asked = [];
    shown = undefined;
    tracker = new SaveTracker({
      ask: (id) => asked.push(id),
      onStatus: (status) => (shown = status),
    });
  });
  afterEach(() => {
    tracker.destroy();
    vi.useRealTimers();
  });

  it('says saved only after the server has confirmed the edit', () => {
    tracker.connected();
    expect(shown).toBe('saved');
    tracker.edited();
    expect([shown, tracker.hasUnsaved]).toEqual(['saving', true]);
    tracker.confirmed(asked[0]!);
    expect([shown, tracker.hasUnsaved]).toEqual(['saved', false]);
  });

  it('asks again for edits made while it waited, one question at a time', () => {
    tracker.connected();
    tracker.edited();
    tracker.edited();
    tracker.edited();
    expect(asked).toEqual([1]);
    tracker.confirmed(1);
    expect(shown).toBe('saving');
    expect(asked).toEqual([1, 3]);
    tracker.confirmed(3);
    expect(shown).toBe('saved');
  });

  it('says not saved when the server does not confirm in time, and recovers', () => {
    tracker.connected();
    tracker.edited();
    vi.advanceTimersByTime(PATIENCE_MS - 1);
    expect(shown).toBe('saving');
    vi.advanceTimersByTime(1);
    expect(shown).toBe('not_saved');
    tracker.edited();
    expect(shown).toBe('not_saved');
    tracker.confirmed(1);
    expect(shown).toBe('saving');
    tracker.confirmed(2);
    expect(shown).toBe('saved');
    vi.advanceTimersByTime(PATIENCE_MS * 2);
    expect(shown).toBe('saved');
  });

  it('does not count steady typing as late', () => {
    tracker.connected();
    for (let i = 0; i < 20; i++) {
      tracker.edited();
      vi.advanceTimersByTime(1_000);
      tracker.confirmed(asked.at(-1)!);
      expect(shown).toBe('saved');
    }
  });

  it('stays quiet about a short interruption', () => {
    tracker.connected();
    tracker.disconnected();
    expect(shown).toBe('saving');
    vi.advanceTimersByTime(PATIENCE_MS - 1);
    tracker.connected();
    vi.advanceTimersByTime(PATIENCE_MS * 2);
    expect(shown).toBe('saved');
  });

  it('says offline after a longer one, however often it tries again', () => {
    tracker.connected();
    for (let i = 0; i < 5; i++) {
      tracker.disconnected();
      vi.advanceTimersByTime(PATIENCE_MS / 5);
    }
    expect(shown).toBe('offline');
    tracker.edited();
    expect([shown, tracker.hasUnsaved, asked]).toEqual(['offline', true, []]);
  });

  it('asks the new connection about edits the old one never confirmed', () => {
    tracker.connected();
    tracker.edited();
    tracker.disconnected();
    tracker.edited();
    tracker.connected();
    expect(asked).toEqual([1, 2]);
    expect(shown).toBe('saving');
    tracker.confirmed(2);
    expect(shown).toBe('saved');
  });

  it('believes no answer about edits that were not made yet', () => {
    tracker.connected();
    tracker.edited();
    tracker.confirmed(99);
    tracker.edited();
    expect([shown, tracker.hasUnsaved]).toEqual(['saving', true]);
  });
});
