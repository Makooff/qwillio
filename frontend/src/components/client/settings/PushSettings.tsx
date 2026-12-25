import { useEffect, useState } from 'react';
import api from '../../../services/api';
import { usePortalT } from '../../../locales/portal';
import { useLang } from '../../../stores/langStore';
import { disablePush, enablePush, pushState, type PushState } from '../../../lib/push';
import { ghostBtnCls, hintCls, primaryBtnCls, rowTitleCls } from '../portal-classes';

/* Les notifications sur CET appareil : un réglage du téléphone, pas du compte. */
export default function PushSettings() {
  const { t } = usePortalT();
  const lang = useLang((s) => s.lang);
  const [state, setState] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  const [note, setNote] = useState<'sent' | 'failed' | null>(null);

  useEffect(() => {
    let alive = true;
    pushState(lang).then((s) => alive && setState(s)).catch(() => alive && setState('off'));
    return () => { alive = false; };
  }, [lang]);

  const run = async (action: () => Promise<PushState>) => {
    setBusy(true);
    setNote(null);
    try { setState(await action()); } catch { setNote('failed'); } finally { setBusy(false); }
  };
  const test = async () => {
    setBusy(true);
    try {
      const { data } = await api.post<{ sent: number }>('/my-dashboard/push/test');
      setNote(data.sent > 0 ? 'sent' : 'failed');
    } catch { setNote('failed'); } finally { setBusy(false); }
  };

  const hint = state === 'install' ? t('push.install')
    : state === 'blocked' ? t('push.blocked')
      : state === 'unsupported' ? t('push.unsupported')
        : state === 'on' ? t('push.on') : t('push.hint');

  return (
    <div className="p-5 flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
      <div className="min-w-0">
        <p className={rowTitleCls}>{t('push.title')}</p>
        <p className={`${hintCls} mt-1`}>{hint}</p>
        <p role="status" className={note ? `${hintCls} mt-1` : 'sr-only'}>
          {note === 'sent' ? t('push.testSent') : note === 'failed' ? t('push.failed') : ''}
        </p>
      </div>
      {state === 'off' && (
        <button type="button" disabled={busy} onClick={() => run(() => enablePush(lang))} className={`${primaryBtnCls} shrink-0`}>{t('push.enable')}</button>
      )}
      {state === 'on' && (
        <div className="flex shrink-0 gap-2">
          <button type="button" disabled={busy} onClick={test} className={ghostBtnCls}>{t('push.test')}</button>
          <button type="button" disabled={busy} onClick={() => run(disablePush)} className={ghostBtnCls}>{t('push.disable')}</button>
        </div>
      )}
    </div>
  );
}
