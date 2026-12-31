import { SyncError } from './errors';

/** Decides WHEN to sync. Pure timers, so it is testable; `run` does the actual work. */
export interface Scheduler {
  /** Local data changed: sync once it has been quiet for `debounceMs`. */
  changed(): void;
  /** Automatic trigger (start, background, online, periodic). Ignored while blocked. */
  poke(): void;
  /** Explicit user request: runs even when blocked. Rejects with the run's error. */
  now(): Promise<void>;
  hasPendingChange(): boolean;
  stop(): void;
}

export interface SchedulerOptions {
  run(): Promise<void>;
  debounceMs?: number;
  intervalMs?: number;
}

/** Errors that only the user can fix: retrying by itself would just hammer the API. */
const FATAL = new Set(['auth', 'forbidden', 'notFound', 'public', 'readOnly', 'badRepo', 'newerSchema']);
const BASE_BACKOFF_MS = 30_000;
const MAX_BACKOFF_MS = 15 * 60_000;

export function createScheduler({ run, debounceMs = 30_000, intervalMs = 5 * 60_000 }: SchedulerOptions): Scheduler {
  let debounce: ReturnType<typeof setTimeout> | null = null;
  let retry: ReturnType<typeof setTimeout> | null = null;
  let running: Promise<void> | null = null;
  let again = false;
  let blocked = false;
  let failures = 0;
  let notBefore = 0;
  let stopped = false;

  const clear = (timer: ReturnType<typeof setTimeout> | null): void => {
    if (timer !== null) clearTimeout(timer);
  };

  /** Single flight: requests made during a run collapse into exactly one more run. */
  const start = (): Promise<void> => {
    if (running) {
      again = true;
      return running;
    }
    clear(debounce);
    clear(retry);
    debounce = retry = null;
    running = (async () => {
      try {
        do {
          again = false;
          await run();
        } while (again && !stopped);
        failures = 0;
        blocked = false;
        notBefore = 0;
      } catch (error) {
        again = false;
        const code = error instanceof SyncError ? error.code : 'server';
        if (FATAL.has(code)) blocked = true;
        else if (!stopped) {
          const backoff = Math.min(BASE_BACKOFF_MS * 2 ** failures, MAX_BACKOFF_MS);
          failures += 1;
          const retryAt = error instanceof SyncError ? error.retryAt : undefined;
          if (retryAt) notBefore = retryAt;
          retry = setTimeout(poke, retryAt ? Math.max(retryAt - Date.now(), 1000) : backoff);
        }
        throw error;
      } finally {
        running = null;
      }
    })();
    return running;
  };

  const poke = (): void => {
    if (stopped || blocked || Date.now() < notBefore) return;
    void start().catch(() => undefined); // reported by `run`
  };

  const interval = setInterval(poke, intervalMs);

  return {
    changed: () => {
      if (stopped) return;
      clear(debounce);
      debounce = setTimeout(() => {
        debounce = null;
        poke();
      }, debounceMs);
    },
    poke,
    now: () => {
      notBefore = 0;
      return start();
    },
    hasPendingChange: () => debounce !== null,
    stop: () => {
      stopped = true;
      clear(debounce);
      clear(retry);
      clearInterval(interval);
    },
  };
}
