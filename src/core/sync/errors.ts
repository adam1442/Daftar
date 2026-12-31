export type SyncErrorCode =
  | 'auth' // token invalid or expired
  | 'forbidden'
  | 'notFound'
  | 'public' // the repository is not private
  | 'readOnly'
  | 'rateLimit'
  | 'offline'
  | 'busy' // the branch kept moving while we tried to push
  | 'newerSchema'
  | 'badRepo' // unparsable owner/name or a foreign manifest
  | 'server';

/** Never carries request headers, so it is safe to log or display. */
export class SyncError extends Error {
  constructor(
    readonly code: SyncErrorCode,
    message: string = code,
    /** Epoch ms before which a retry is pointless (rate limit). */
    readonly retryAt?: number,
  ) {
    super(message);
    this.name = 'SyncError';
  }
}
