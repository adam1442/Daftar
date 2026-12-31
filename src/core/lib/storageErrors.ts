/** True when a write failed because the browser/device is out of storage (Dexie wraps the DOMException). */
export function isQuotaError(error: unknown, depth = 0): boolean {
  if (typeof error !== 'object' || error === null || depth > 3) return false;
  const e = error as { name?: unknown; inner?: unknown; cause?: unknown };
  return (
    e.name === 'QuotaExceededError' ||
    isQuotaError(e.inner, depth + 1) ||
    isQuotaError(e.cause, depth + 1)
  );
}
