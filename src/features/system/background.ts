import { startSearchSync } from '@/features/command/searchSync';
import { startAutosave } from '@/features/io/autosave';
import { startAutoSnapshots } from '@/features/history/autoSnapshot';
import { startReminders } from '@/features/reminders/runtime';
import { startSync } from '@/features/sync/controller';
import { startUpdateChecks } from '@/features/update/controller';
import { backupRepo } from '@/core/repo/backupRepo';

/**
 * Everything that must not delay first paint: the search index, the daily backup and the optional
 * folder auto-save. Loaded lazily (a separate chunk) and started when the browser is idle.
 */
export function startBackground(): () => void {
  const stops = [startSearchSync(), startAutosave(), startAutoSnapshots(), startReminders(), startSync(), startUpdateChecks()];
  const timer = setTimeout(() => void backupRepo.ensureDaily(Date.now()).catch(() => undefined), 8_000);
  return () => {
    clearTimeout(timer);
    for (const stop of stops) stop();
  };
}
