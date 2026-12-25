import { usePortalT } from '../../locales/portal';

/** Le message laissé par l'appelant, noté mot pour mot pendant l'appel. */
export interface CallMessageData {
  text: string;
  forPerson: string | null;
  callbackWhen: string | null;
  phone: string | null;
  urgent: boolean;
}

export default function CallMessage({ message }: { message?: CallMessageData | null }) {
  const { t } = usePortalT();
  if (!message) return null;
  const facts: [string, string][] = [];
  if (message.forPerson) facts.push([t('calls.msg.for'), message.forPerson]);
  if (message.callbackWhen) facts.push([t('calls.msg.when'), message.callbackWhen]);
  if (message.phone) facts.push([t('calls.msg.phone'), message.phone]);
  return (
    <div>
      <p className="text-xs text-portal-sec mb-2">
        {t('calls.msg.title')}
        {message.urgent && <span className="ml-2 font-medium text-portal-ink">{t('calls.msg.urgent')}</span>}
      </p>
      <div className="bg-portal-field rounded-xl p-4 space-y-3">
        {message.text && (
          <p className="text-[13px] text-portal-ink leading-relaxed whitespace-pre-line break-words">{message.text}</p>
        )}
        {facts.length > 0 && (
          <dl className="space-y-1.5">
            {facts.map(([label, value]) => (
              <div key={label} className="flex items-baseline justify-between gap-4 text-[13px]">
                <dt className="shrink-0 text-portal-sec">{label}</dt>
                <dd className="min-w-0 break-words text-right text-portal-ink">{value}</dd>
              </div>
            ))}
          </dl>
        )}
      </div>
    </div>
  );
}
