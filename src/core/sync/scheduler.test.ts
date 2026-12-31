import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { SyncError } from './errors';
import { createScheduler } from './scheduler';

describe('sync scheduler', () => {
  beforeEach(() => vi.useFakeTimers());
  afterEach(() => vi.useRealTimers());

  it('waits for quiet, never overlaps and reruns once', async () => {
    let active = 0;
    let max = 0;
    const run = vi.fn(async () => {
      max = Math.max(max, ++active);
      await new Promise((r) => setTimeout(r, 1000));
      active -= 1;
    });
    const s = createScheduler({ run });
    s.changed();
    await vi.advanceTimersByTimeAsync(20_000);
    s.changed();
    await vi.advanceTimersByTimeAsync(20_000);
    expect(run).not.toHaveBeenCalled();
    await vi.advanceTimersByTimeAsync(10_000);
    s.poke();
    s.poke();
    await vi.advanceTimersByTimeAsync(5000);
    expect(run).toHaveBeenCalledTimes(2);
    expect(max).toBe(1);
    s.stop();
  });

  it('backs off on rate limits and stops on a bad token until asked', async () => {
    let error: SyncError | null = new SyncError('rateLimit', 'x', Date.now() + 100_000);
    const run = vi.fn(async () => {
      if (error) throw error;
    });
    const s = createScheduler({ run, intervalMs: 10_000 });
    s.poke();
    await vi.advanceTimersByTimeAsync(90_000);
    expect(run).toHaveBeenCalledTimes(1);
    error = new SyncError('auth');
    await vi.advanceTimersByTimeAsync(60_000);
    expect(run).toHaveBeenCalledTimes(2);
    error = null;
    await s.now();
    expect(run).toHaveBeenCalledTimes(3);
    s.stop();
  });
});
