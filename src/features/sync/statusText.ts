import { formatDateTime } from '@/core/lib/date';
import { useT } from '@/i18n/useT';
import { useSettingsStore } from '@/store/settingsStore';
import { useSyncStore } from '@/store/syncStore';

/** "Synced · Last sync: …" in the user's language, calendar and digits. */
export function useSyncStatusText(): string {
  const t = useT();
  const status = useSyncStore((s) => s.status);
  const lastSyncAt = useSyncStore((s) => s.lastSyncAt);
  const language = useSettingsStore((s) => s.language);
  const calendar = useSettingsStore((s) => s.calendar);
  const digits = useSettingsStore((s) => s.digits);
  const key = status === 'idle' && lastSyncAt === null ? 'pending' : status;
  const label = t(`sync.status.${key}`);
  if (lastSyncAt === null) return label;
  const time = formatDateTime(lastSyncAt, { language, calendar, digits });
  return `${label} · ${t('sync.last', { time })}`;
}
