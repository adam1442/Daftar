import { useState, type FormEvent } from 'react';
import { SyncError, type SyncErrorCode } from '@/core/sync/errors';
import { useT } from '@/i18n/useT';
import { useSyncStore } from '@/store/syncStore';
import { Button } from '@/ui/Button';
import { Input } from '@/ui/Input';
import { useSyncStatusText } from './statusText';
import styles from './SyncSettings.module.css';

// Loaded on demand: the engine is not needed until the user (or the background job) asks for it.
const controller = () => import('./controller');

const HELP_STEPS = ['sync.help.1', 'sync.help.2', 'sync.help.3', 'sync.help.4', 'sync.help.5'] as const;
const TOKEN_URL = 'https://github.com/settings/personal-access-tokens/new';

/** Settings section: connect a private repository and control synchronisation. */
export function SyncSettings() {
  const t = useT();
  const { repo, enabled, status, error, conflicts } = useSyncStore();
  const statusText = useSyncStatusText();
  const [repoInput, setRepoInput] = useState<string | null>(null);
  const [token, setToken] = useState('');
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<'ok' | SyncErrorCode | null>(null);
  const repoValue = repoInput ?? repo ?? '';

  const attempt = async (action: 'test' | 'connect'): Promise<void> => {
    setBusy(true);
    setResult(null);
    try {
      const api = await controller();
      if (action === 'test') {
        await api.testConnection(repoValue, token);
        setResult('ok');
      } else {
        await api.connect(repoValue, token);
        setToken('');
        setRepoInput(null);
      }
    } catch (failure) {
      setResult(failure instanceof SyncError ? failure.code : 'server');
    } finally {
      setBusy(false);
    }
  };

  const submit = (event: FormEvent): void => {
    event.preventDefault();
    void attempt('connect');
  };

  return (
    <section className={styles['section']} aria-labelledby="settings-sync-title">
      <h3 id="settings-sync-title" className={styles['title']}>
        {t('sync.title')}
      </h3>
      <p className={styles['hint']}>{t('sync.intro')}</p>

      <form className={styles['form']} onSubmit={submit}>
        <label className={styles['field']}>
          <span>{t('sync.repo')}</span>
          <Input
            dir="ltr"
            value={repoValue}
            placeholder="owner/name"
            autoCapitalize="off"
            autoCorrect="off"
            spellCheck={false}
            onChange={(e) => setRepoInput(e.target.value)}
          />
        </label>
        <label className={styles['field']}>
          <span>{t('sync.token')}</span>
          <Input
            dir="ltr"
            type="password"
            autoComplete="off"
            value={token}
            placeholder={repo ? '••••••••' : 'github_pat_…'}
            onChange={(e) => setToken(e.target.value)}
          />
        </label>
        {repo ? <p className={styles['hint']}>{t('sync.token.kept')}</p> : null}
        <div className={styles['actions']}>
          <Button disabled={busy || !repoValue} onClick={() => void attempt('test')}>
            {t('sync.test')}
          </Button>
          <Button type="submit" variant="primary" disabled={busy || !repoValue || (!token && !repo)}>
            {t('sync.connect')}
          </Button>
        </div>
        {result ? (
          <p className={result === 'ok' ? styles['hint'] : styles['error']} role="status">
            {result === 'ok' ? t('sync.test.ok') : t(`sync.error.${result}`)}
          </p>
        ) : null}
      </form>

      {repo ? (
        <div className={styles['form']}>
          <label className={styles['check']}>
            <input
              type="checkbox"
              checked={enabled}
              onChange={(e) => {
                const next = e.target.checked;
                void controller().then((api) => api.setSyncEnabled(next));
              }}
            />
            <span>{t('sync.enabled')}</span>
          </label>
          <p className={styles['hint']} role="status">
            {statusText}
          </p>
          {error ? <p className={styles['error']}>{t(`sync.error.${error}`)}</p> : null}
          {conflicts > 0 ? (
            <p className={styles['hint']}>{t('sync.conflicts', { count: conflicts })}</p>
          ) : null}
          <div className={styles['actions']}>
            <Button
              disabled={!enabled || status === 'syncing'}
              onClick={() => void controller().then((api) => api.syncNow())}
            >
              {t('sync.now')}
            </Button>
            <Button
              variant="danger"
              onClick={() => void controller().then((api) => api.disconnect())}
            >
              {t('sync.disconnect')}
            </Button>
          </div>
          <p className={styles['hint']}>{t('sync.disconnect.hint')}</p>
        </div>
      ) : null}

      <details className={styles['help']}>
        <summary>{t('sync.help')}</summary>
        <ol>
          {HELP_STEPS.map((key) => (
            <li key={key}>{t(key)}</li>
          ))}
        </ol>
        <a href={TOKEN_URL} target="_blank" rel="noreferrer noopener">
          {t('sync.help.link')}
        </a>
      </details>
    </section>
  );
}
