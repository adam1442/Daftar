import { useEffect, useRef, useState } from 'react';
import { parseNotes } from '@/core/update/notes';
import { assetUrl, hasPackage, packageName, type UpdateTarget } from '@/core/update/release';
import type { MessageKey } from '@/i18n';
import { useFormat, useT } from '@/i18n/useT';
import { platform } from '@/platform';
import { useUpdateStore, type UpdateState } from '@/store/updateStore';
import { Button } from '@/ui/Button';
import { checkNow, installUpdate } from './controller';
import styles from './UpdatePanel.module.css';

const ERRORS: Record<NonNullable<UpdateState['error']>, MessageKey> = {
  offline: 'update.error.offline',
  rateLimit: 'update.error.rateLimit',
  server: 'update.error.server',
  network: 'update.error.network',
  'not-found': 'update.error.notFound',
  checksum: 'update.error.checksum',
  'invalid-package': 'update.error.package',
  'not-portable': 'update.error.notPortable',
  permission: 'update.error.permission',
  busy: 'update.error.busy',
  unsupported: 'update.error.unsupported',
  apply: 'update.error.apply',
  install: 'update.error.install',
  save: 'update.error.save',
};

/** Current version, manual check, release notes and the one-button update. Native apps only. */
export function UpdatePanel({ version }: { version: string | null }) {
  const t = useT();
  const format = useFormat();
  const { phase, release, error, progress, needsPermission, reveal } = useUpdateStore();
  const root = useRef<HTMLDivElement>(null);
  const [opening, setOpening] = useState(false);

  useEffect(() => {
    if (!reveal) return;
    root.current?.scrollIntoView?.({ block: 'start' });
    useUpdateStore.setState({ reveal: false });
  }, [reveal]);

  const updates = platform.updates;
  if (!updates) return null;
  const target: UpdateTarget = platform.kind === 'android' ? 'android' : 'windows';
  const installable = release ? hasPackage(release, target) : false;
  const working = phase === 'downloading' || phase === 'installing';
  const notes = release ? parseNotes(release.notes) : [];
  const percent = progress === null ? null : Math.round(progress * 100);

  const openInBrowser = (): void => {
    if (!release || opening) return;
    setOpening(true);
    const name = packageName(target, release.version);
    const url =
      target === 'android' && release.files.includes(name)
        ? assetUrl(release.version, name)
        : release.pageUrl;
    void updates
      .openInBrowser(url)
      .catch(() => undefined)
      .finally(() => setOpening(false));
  };

  return (
    <div ref={root} className={styles['panel']}>
      <div className={styles['head']}>
        <span>
          {t('update.version', { value: version ? format.digits(version) : t('desktop.unknown') })}
        </span>
        <Button
          type="button"
          disabled={working || phase === 'checking' || phase === 'ready' || !version}
          onClick={() => void checkNow(true)}
        >
          {phase === 'checking' ? t('update.checking') : t('update.check')}
        </Button>
      </div>
      <p className={styles['status']} role="status">
        {phase === 'current' ? t('update.current') : null}
        {release ? t('update.available', { value: format.digits(release.version) }) : null}
      </p>
      {release ? (
        <>
          {/* Focusable so that long notes can be scrolled with the keyboard. */}
          {/* eslint-disable-next-line jsx-a11y/no-noninteractive-tabindex */}
          <section className={styles['notes']} aria-label={t('update.notes')} tabIndex={0}>
            <strong>{t('update.notes')}</strong>
            {notes.length === 0 ? <p>{t('update.noNotes')}</p> : null}
            {notes.map((block, index) => (
              <p key={index} className={styles[block.kind]} dir="auto">
                {block.text}
              </p>
            ))}
          </section>
          {working ? (
            <div className={styles['progress']}>
              <span role="status">
                {phase === 'installing'
                  ? t('update.installing')
                  : percent === null
                    ? t('update.downloading')
                    : t('update.downloadingValue', { value: format.digits(`${percent}%`) })}
              </span>
              <progress
                aria-label={t('update.downloading')}
                max={1}
                value={phase === 'installing' || progress === null ? undefined : progress}
              />
            </div>
          ) : null}
          {phase === 'ready' ? (
            <p className={styles['status']} role="status">
              {t(needsPermission ? 'update.permission' : 'update.ready')}
            </p>
          ) : null}
          {!installable ? <p className={styles['status']}>{t('update.missing')}</p> : null}
          <div className={styles['actions']}>
            {installable ? (
              <Button
                type="button"
                variant="primary"
                disabled={working || phase === 'checking'}
                onClick={() => void installUpdate()}
              >
                {t(phase === 'ready' ? 'update.installNow' : 'update.install')}
              </Button>
            ) : null}
            <Button type="button" disabled={opening} onClick={openInBrowser}>
              {t('update.browser')}
            </Button>
          </div>
          {installable ? <p className={styles['hint']}>{t('update.install.hint')}</p> : null}
        </>
      ) : null}
      {error ? (
        <p className={styles['error']} role="alert">
          {t(ERRORS[error])}
        </p>
      ) : null}
    </div>
  );
}
