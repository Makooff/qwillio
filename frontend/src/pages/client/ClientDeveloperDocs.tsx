import { Link } from 'react-router-dom';
import { ArrowLeft, ExternalLink } from '../../components/icons';
import { apiBaseUrl } from '../../services/api';
import { WEBHOOK_EVENT_TYPES, webhooksCopy } from '../../components/client/webhooks-copy';
import { usePortalT } from '../../locales/portal';

/**
 * La documentation développeurs du portail: l'API par clé et les webhooks.
 *
 * Les exemples de code restent en anglais (noms de variables, commentaires):
 * c'est la langue de ceux qui les collent. Le texte autour vient de
 * `webhooks-copy.ts`, pour que la traduction se fasse au même endroit que
 * la section Webhooks.
 */


export const VERIFY_EXAMPLE = `// Node 18+, Express. npm install express
const crypto = require('crypto');
const express = require('express');

const app = express();
const SECRET = process.env.QWILLIO_WEBHOOK_SECRET; // whsec_...
const TOLERANCE_SECONDS = 300;

function verify(header, rawBody) {
  const parts = Object.fromEntries(
    String(header || '').split(',').map((p) => p.trim().split('=', 2)),
  );
  const t = Number(parts.t);
  if (!Number.isInteger(t) || !parts.v1) return false;
  if (Math.abs(Date.now() / 1000 - t) > TOLERANCE_SECONDS) return false;

  const expected = crypto
    .createHmac('sha256', SECRET)
    .update(\`\${t}.\${rawBody}\`, 'utf8')
    .digest();
  const given = Buffer.from(parts.v1, 'hex');
  return given.length === expected.length && crypto.timingSafeEqual(given, expected);
}

// The RAW body: express.json() would re-serialise it and break the signature.
app.post('/webhooks/qwillio', express.raw({ type: 'application/json' }), (req, res) => {
  const rawBody = req.body.toString('utf8');
  if (!verify(req.get('Qwillio-Signature'), rawBody)) return res.sendStatus(400);

  const event = JSON.parse(rawBody);
  // Deduplicate on event.id: the same event can be delivered more than once.
  switch (event.type) {
    case 'booking.created':
      // event.data.bookingDate, event.data.bookingTime, event.data.customerName ...
      break;
    case 'call.completed':
      break;
  }
  res.sendStatus(204); // answer fast, do slow work in the background
});

app.listen(3000);`;

export const ENVELOPE_EXAMPLE = `{
  "id": "evt_5f2c9a0d81e44b7c3a91d2e0",
  "type": "booking.created",
  "apiVersion": "2026-12-01",
  "createdAt": "2026-12-05T09:14:03.000Z",
  "data": {
    "id": "6c1e5b2a-0f7d-4a8e-9b3c-2d1f0e9a8b7c",
    "callId": "a2b3c4d5-e6f7-4890-a1b2-c3d4e5f60718",
    "customerName": "Jean Dupont",
    "customerPhone": "+32470000000",
    "customerEmail": null,
    "bookingDate": "2026-12-12",
    "bookingTime": "10:30",
    "serviceType": "Contrôle",
    "partySize": null,
    "specialRequests": null,
    "status": "confirmed",
    "createdAt": "2026-12-05T09:14:02.000Z"
  }
}`;

const CURL_EXAMPLE = (base: string) => `curl ${base}/v1/calls?limit=20 \\
  -H "X-API-Key: qw_..."`;

const h2 = 'text-[15px] font-semibold text-portal-ink';
const body = 'mt-2 text-[13px] leading-relaxed text-portal-sec';
const pre = 'mt-3 overflow-x-auto rounded-xl border border-portal-line bg-black/30 p-4 font-mono text-[12px] leading-relaxed text-portal-ink';
const th = 'px-3 py-2 text-left text-[11.5px] font-medium text-portal-sec';
const td = 'px-3 py-2 align-top text-[12.5px] text-portal-sec';

export default function ClientDeveloperDocs() {
  const t = webhooksCopy(usePortalT().lang).docs;
  const specUrl = `${apiBaseUrl}/public/openapi.json`;
  const v1 = `${apiBaseUrl}/v1`;
  return (
    <div className="max-w-3xl space-y-10 pb-16">
      <div>
        <Link to="/dashboard/integrations" className="inline-flex items-center gap-1.5 text-[12px] text-portal-sec hover:text-portal-ink transition-colors">
          <ArrowLeft className="w-3.5 h-3.5" /> {t.back}
        </Link>
        <h1 className="mt-3 text-[20px] font-semibold text-portal-ink">{t.title}</h1>
        <p className={body}>{t.intro}</p>
        <a href={specUrl} target="_blank" rel="noreferrer" className="mt-3 inline-flex items-center gap-1.5 text-[12.5px] font-medium text-portal-ink hover:text-portal-ink transition-colors">
          <ExternalLink className="w-3.5 h-3.5" /> {t.specLink}
        </a>
      </div>

      <section aria-labelledby="docs-auth">
        <h2 id="docs-auth" className={h2}>{t.authTitle}</h2>
        <p className={body}>{t.authBody}</p>
        <p className="mt-3 text-[12px] text-portal-sec">{t.baseUrl} : <code className="font-mono text-portal-ink">{v1}</code></p>
        <pre className={pre}><code>{CURL_EXAMPLE(apiBaseUrl)}</code></pre>
      </section>

      <section aria-labelledby="docs-endpoints">
        <h2 id="docs-endpoints" className={h2}>{t.endpointsTitle}</h2>
        <div className="mt-3 overflow-x-auto rounded-xl border border-portal-line">
          <table className="w-full">
            <thead><tr className="border-b border-portal-line">
              <th className={th}>{t.endpointsCols.method}</th><th className={th}>{t.endpointsCols.path}</th><th className={th}>{t.endpointsCols.what}</th>
            </tr></thead>
            <tbody className="divide-y divide-portal-line">
              {t.endpoints.map(e => (
                <tr key={e.path}>
                  <td className={`${td} tabular-nums`}>GET</td>
                  <td className={`${td} tabular-nums text-portal-ink`}>/v1{e.path}</td>
                  <td className={td}>{e.what}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
        <p className={body}>{t.paginationBody}</p>
      </section>

      <section aria-labelledby="docs-webhooks">
        <h2 id="docs-webhooks" className={h2}>{t.webhooksTitle}</h2>
        <p className={body}>{t.webhooksBody}</p>
        <div className="mt-3 overflow-x-auto rounded-xl border border-portal-line">
          <table className="w-full">
            <thead><tr className="border-b border-portal-line">
              <th className={th}>{t.eventsCols.event}</th><th className={th}>{t.eventsCols.when}</th>
            </tr></thead>
            <tbody className="divide-y divide-portal-line">
              {WEBHOOK_EVENT_TYPES.map(ev => (
                <tr key={ev}>
                  <td className={`${td} tabular-nums text-portal-ink whitespace-nowrap`}>{ev}</td>
                  <td className={td}>{t.eventsWhen[ev]}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        <h3 className="mt-6 text-[13px] font-medium text-portal-ink">{t.headersTitle}</h3>
        <ul className="mt-2 space-y-1.5">
          {t.headers.map(hd => (
            <li key={hd.name} className="text-[12.5px] text-portal-sec">
              <code className="font-mono text-portal-ink">{hd.name}</code> : {hd.what}
            </li>
          ))}
        </ul>

        <h3 className="mt-6 text-[13px] font-medium text-portal-ink">{t.envelopeTitle}</h3>
        <pre className={pre}><code>{ENVELOPE_EXAMPLE}</code></pre>
      </section>

      <section aria-labelledby="docs-verify">
        <h2 id="docs-verify" className={h2}>{t.verifyTitle}</h2>
        <p className={body}>{t.verifyBody}</p>
        <pre className={pre} data-testid="verify-example"><code>{VERIFY_EXAMPLE}</code></pre>
      </section>

      <section aria-labelledby="docs-idempotency">
        <h2 id="docs-idempotency" className={h2}>{t.idempotencyTitle}</h2>
        <p className={body}>{t.idempotencyBody}</p>
      </section>
    </div>
  );
}
