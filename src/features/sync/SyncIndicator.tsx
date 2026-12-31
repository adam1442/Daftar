import { Cloud, CloudAlert, CloudOff, RefreshCw } from 'lucide-react';
import { useSyncStore } from '@/store/syncStore';
import { useUiStore } from '@/store/uiStore';
import { IconButton } from '@/ui/IconButton';
import { useSyncStatusText } from './statusText';
import styles from './SyncSettings.module.css';

const ICONS = {
  off: Cloud,
  paused: CloudOff,
  idle: Cloud,
  syncing: RefreshCw,
  offline: CloudOff,
  error: CloudAlert,
} as const;

/** Top-bar status of GitHub sync; hidden until a repository is connected. Opens the settings. */
export function SyncIndicator() {
  const status = useSyncStore((s) => s.status);
  const text = useSyncStatusText();
  const openSettings = useUiStore((s) => s.setSettingsOpen);
  if (status === 'off') return null;
  const Icon = ICONS[status];
  return (
    <IconButton label={text} data-sync-status={status} onClick={() => openSettings(true)}>
      <Icon
        size={16}
        aria-hidden="true"
        className={status === 'syncing' ? styles['spin'] : status === 'error' ? styles['bad'] : undefined}
      />
    </IconButton>
  );
}
