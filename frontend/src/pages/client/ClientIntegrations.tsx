import { useEffect, useState } from 'react';
import { motion } from 'framer-motion';
import { PhoneCall, Send, Bell, Loader2, X } from '../../components/icons';
import api from '../../services/api';
import ApiKeysSection from '../../components/client/ApiKeysSection';
import WebhooksSection from '../../components/client/WebhooksSection';
import {
  INTEGRATIONS_CATALOG_URL, integrationBadge,
  type IntegrationEntry, type IntegrationVerb,
} from '../../components/client/integration-status';
import { usePortalT, type PortalKey } from '../../locales/portal';
import BookingEventTypePicker from '../../components/client/BookingEventTypePicker';

/**
 * Les intégrations, rangées par ce qu'elles FONT.
 *
 * Le réflexe est de les ranger par catégorie (CRM, agenda, messagerie) et de
 * poser une grille de logos. C'est ce que fait la concurrence, et c'est ce qui
 * produit une page où tout se ressemble et où rien ne dit à quoi ça sert.
 *
 * Trois sections, trois verbes, et la première est la seule qui distingue une
 * réceptionniste d'un formulaire de contact: ce que l'agent LIT pendant l'appel
 * change ce qu'il DIT. Les deux autres se contentent de ranger le résultat
 * ailleurs, ce qui est utile mais ne s'entend pas au téléphone.
 *
 * L'état est écrit tel que le serveur l'envoie, jamais embelli. « Bientôt »
 * reste « bientôt »: une carte qui afficherait « connecté » sur une intégration
 * que la synchro ignore serait découverte par le client en cherchant ses leads
 * chez lui, ce qui coûte plus cher que l'aveu.
 */

type Verb = IntegrationVerb;
type Entry = IntegrationEntry;

const SECTIONS: { verb: Verb; icon: typeof PhoneCall; title: PortalKey; blurb: PortalKey }[] = [
  {
    verb: 'read_live',
    icon: PhoneCall,
    title: 'int.sec.live',
    blurb: 'int.sec.live.d',
  },
  {
    verb: 'write_after',
    icon: Send,
    title: 'int.sec.after',
    blurb: 'int.sec.after.d',
  },
  {
    verb: 'notify',
    icon: Bell,
    title: 'int.sec.notify',
    blurb: 'int.sec.notify.d',
  },
];

/**
 * Google Agenda, nommé une fois.
 *
 * C'est la seule entrée du catalogue dont le branchement ne passe pas par la
 * route CRM: son jeton vit sur la fiche client, posé par un tour OAuth, et
 * quatre endroits de cette page doivent le savoir.
 */
const GCAL = 'google-calendar';
const OUTLOOK = 'outlook-calendar';
/* Calendly et Cal.com: agendas de réservation, leurs identifiants vivent sur la
   fiche client et passent par `/my-dashboard/integrations/*`, pas par la route
   CRM générique (qui les refuse). */
const CALENDLY = 'calendly';
const CALCOM = 'cal-com';
const BOOKING_BACKENDS = [CALENDLY, CALCOM];

const badge = integrationBadge;

export default function ClientIntegrations() {
  const { t, lang, locale } = usePortalT();
  const [entries, setEntries] = useState<Entry[]>([]);
  const [loading, setLoading] = useState(true);
  const [failed, setFailed] = useState(false);
  /* Le fournisseur en cours de branchement, ou null. Un seul à la fois: le
     formulaire tient dans la carte plutôt que dans une fenêtre, parce qu'on
     colle une URL et qu'ouvrir une modale pour un champ est disproportionné. */
  const [opening, setOpening] = useState<string | null>(null);
  const [secret, setSecret] = useState('');
  const [saving, setSaving] = useState(false);
  /* L'erreur porte l'identifiant de la carte qui l'a produite.
     Google Agenda part chez Google sans ouvrir de formulaire: une erreur
     globale s'afficherait donc sous une carte qui n'a rien demandé, ou nulle
     part. Attachée à sa carte, elle se lit là où le clic a eu lieu. */
  const [problem, setProblem] = useState<{ id: string; text: string } | null>(null);
  /* Le test d'agenda: quel fournisseur est en train d'écrire, et le résultat du
     dernier essai. Un agenda connecté ne prouve rien tant qu'on n'a pas vu un
     événement apparaître dedans — l'appel de test, lui, n'écrit jamais. */
  const [testing, setTesting] = useState<string | null>(null);
  const [testOutcome, setTestOutcome] = useState<{ id: string; ok: boolean; text: string } | null>(null);

  const load = () => {
    api.get(INTEGRATIONS_CATALOG_URL)
      .then(r => setEntries(r.data.integrations ?? []))
      .catch(() => setFailed(true))
      .finally(() => setLoading(false));
  };

  useEffect(load, []);

  /* Retour du tour OAuth de Calendly: le serveur nous renvoie ici avec
     `?calendly=connected|failed`. On le dit sur sa carte, puis on retire le
     paramètre pour qu'un rechargement ne le répète pas. */
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const outcome = params.get('calendly');
    if (!outcome) return;
    if (outcome === 'connected') setTestOutcome({ id: CALENDLY, ok: true, text: t('bb.calendlyConnected') });
    else setProblem({ id: CALENDLY, text: t('bb.calendlyFailed') });
    params.delete('calendly');
    const query = params.toString();
    window.history.replaceState(null, '', window.location.pathname + (query ? `?${query}` : ''));
  }, []);

  /** Le message du serveur, qui sait pourquoi il refuse, sinon un repli. */
  const serverSaid = (e: unknown, fallback: string): string => {
    const data = (e as { response?: { data?: { error?: string; requiredPlan?: string } } })?.response?.data;
    /* Le seul code qu'on traduit ici: le serveur répond `plan_required`, qui
       n'est pas une phrase, et l'afficher tel quel serait un cul-de-sac. */
    if (data?.error === 'plan_required') {
      const plan = data.requiredPlan ? data.requiredPlan.charAt(0).toUpperCase() + data.requiredPlan.slice(1) : 'Pro';
      return t('int.planRequired', { plan });
    }
    return data?.error || fallback;
  };

  /**
   * Google Agenda, qui ne se branche comme aucune autre.
   *
   * Les autres cartes reçoivent un secret qu'on poste. Celle-ci part chez
   * Google, revient sur l'adresse déclarée dans sa console (la réceptionniste,
   * et elle seule), et c'est cette page-là qui termine la poignée de main puis
   * nous renvoie ici. D'où l'adresse de départ déposée avant le saut: sans
   * elle, le client revient d'un tour d'OAuth réussi sur un écran qui ne parle
   * pas d'agenda.
   */
  const connectGoogleCalendar = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const { data } = await api.get('/my-dashboard/integrations/google-calendar/auth-url');
      sessionStorage.setItem('gcalReturnTo', window.location.pathname);
      /* L'adresse de retour est retenue AVANT de partir: si Google refuse pour
         `redirect_uri_mismatch`, il ne dit jamais laquelle il a reçue, et le
         refus s'affiche sur SA page, d'où l'on ne peut plus rien montrer. */
      if (data.redirectUri) sessionStorage.setItem('gcalRedirectUri', data.redirectUri);
      window.location.href = data.url;
    } catch (e: unknown) {
      setProblem({ id: GCAL, text: serverSaid(e, t('int.googleFailed')) });
      setSaving(false);
    }
  };

  /**
   * Outlook suit exactement le même chemin, et la clé `gcalReturnTo` est
   * réutilisée à dessein : c'est la page qui traite le retour qui la lit, et
   * elle ne sait pas quel fournisseur a parlé. Deux clés distinctes
   * laisseraient un client revenir sur la réceptionniste au lieu d'ici.
   */
  const connectOutlookCalendar = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const { data } = await api.get('/my-dashboard/integrations/outlook-calendar/auth-url');
      sessionStorage.setItem('gcalReturnTo', window.location.pathname);
      if (data.redirectUri) sessionStorage.setItem('gcalRedirectUri', data.redirectUri);
      window.location.href = data.url;
    } catch (e: unknown) {
      setProblem({ id: OUTLOOK, text: serverSaid(e, t('int.microsoftFailed')) });
      setSaving(false);
    }
  };

  /** Calendly part chez Calendly; le retour arrive sur notre serveur, qui revient ici. */
  const connectCalendly = async () => {
    setSaving(true);
    setProblem(null);
    try {
      const { data } = await api.get('/my-dashboard/integrations/calendly/auth-url');
      window.location.href = data.url;
    } catch (e: unknown) {
      const code = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setProblem({ id: CALENDLY, text: code === 'calendly_not_configured' ? t('bb.notConfigured') : t('bb.calendlyFailed') });
      setSaving(false);
    }
  };

  /** Cal.com: la clé est vérifiée par le serveur (il liste les types de rendez-vous) avant d'être enregistrée. */
  const connectCalcom = async () => {
    setSaving(true);
    setProblem(null);
    try {
      await api.post('/my-dashboard/integrations/cal-com/connect', { apiKey: secret.trim() });
      setEntries(list => list.map(e => (e.id === CALCOM ? { ...e, connected: true } : e)));
      setOpening(null);
      setSecret('');
    } catch (e: unknown) {
      const code = (e as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setProblem({
        id: CALCOM,
        text: code === 'invalid_credentials' ? t('bb.invalidKey') : code === 'no_event_type' ? t('bb.noEventType') : t('int.connectFailed'),
      });
    } finally {
      setSaving(false);
    }
  };

  const connect = async (entry: Entry) => {
    if (entry.id === GCAL) return connectGoogleCalendar();
    if (entry.id === OUTLOOK) return connectOutlookCalendar();
    if (entry.id === CALENDLY) return connectCalendly();
    if (entry.id === CALCOM) return connectCalcom();

    setSaving(true);
    setProblem(null);
    try {
      /* Une URL et une clé d'API ne voyagent pas dans le même champ: le
         serveur valide l'URL (une adresse interne serait appelée toutes les
         quinze minutes depuis notre propre serveur) et range la clé comme un
         jeton. Les confondre ferait refuser les deux. */
      const payload = entry.setup === 'apiKey'
        ? { accessToken: secret.trim() }
        : { config: { webhookUrl: secret.trim() } };
      await api.post(`/crm/integrations/${entry.id}/connect`, payload);
      setEntries(list => list.map(e => (e.id === entry.id ? { ...e, connected: true } : e)));
      setOpening(null);
      setSecret('');
    } catch (e: unknown) {
      /* Le message du serveur tel quel: c'est lui qui sait pourquoi une URL est
         refusée (adresse interne, absence de HTTPS), et le réécrire ici ferait
         diverger les deux au premier changement de règle. */
      setProblem({ id: entry.id, text: serverSaid(e, t('int.connectFailed')) });
    } finally {
      setSaving(false);
    }
  };

  const disconnect = async (entry: Entry) => {
    setEntries(list => list.map(e => (e.id === entry.id ? { ...e, connected: false } : e)));
    try {
      if (entry.id === GCAL) await api.delete('/my-dashboard/integrations/google-calendar');
      else if (entry.id === OUTLOOK) await api.delete('/my-dashboard/integrations/outlook-calendar');
      else if (BOOKING_BACKENDS.includes(entry.id)) await api.delete(`/my-dashboard/integrations/${entry.id}`);
      else await api.post(`/crm/integrations/${entry.id}/disconnect`);
    } catch {
      // Remettre l'état vrai plutôt que laisser croire à une déconnexion.
      setEntries(list => list.map(e => (e.id === entry.id ? { ...e, connected: true } : e)));
    }
  };

  /** Écrire un vrai événement de test dans l'agenda connecté, et le dire. */
  const testCalendar = async (entry: Entry) => {
    setTesting(entry.id);
    setTestOutcome(null);
    try {
      const endpoint = entry.id === GCAL
        ? '/my-dashboard/integrations/google-calendar/test'
        : '/my-dashboard/integrations/outlook-calendar/test';
      const { data } = await api.post(endpoint);
      const start = data?.start ? new Date(data.start) : null;
      const when = start && !Number.isNaN(start.getTime())
        ? start.toLocaleString(locale, { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
        : '';
      setTestOutcome({
        id: entry.id, ok: true,
        text: t('int.testOk', { when: when ? ` (${when})` : '' }),
      });
    } catch (e: unknown) {
      setTestOutcome({ id: entry.id, ok: false, text: serverSaid(e, t('int.testFailed')) });
    } finally {
      setTesting(null);
    }
  };

  if (loading) {
    return (
      <div className="flex items-center gap-2.5 py-16 text-[13px] text-portal-sec" aria-busy="true">
        <Loader2 className="w-4 h-4 animate-spin" />
        {t('int.loading')}
      </div>
    );
  }

  if (failed) {
    return (
      <p className="py-16 text-[13px] text-portal-sec">
        {t('int.loadFailed')}
      </p>
    );
  }

  return (
    <div className="max-w-3xl space-y-12 pb-16">
      <p className="text-[13px] leading-relaxed text-portal-sec">
        {t('int.intro')}
      </p>

      {SECTIONS.map(section => {
        /* Un fournisseur qui sert deux verbes n'apparaît qu'une fois, sous le
           plus fort: le voir deux fois donnerait l'impression de deux
           intégrations à brancher. */
        const mine = entries.filter(e => e.verbs[0] === section.verb);
        if (mine.length === 0) return null;
        const Icon = section.icon;
        const live = section.verb === 'read_live';

        return (
          <section key={section.verb}>
            <div className="flex items-baseline gap-2.5">
              <Icon className="w-4 h-4 shrink-0 translate-y-0.5 text-portal-ink" />
              <h2 className="text-[15px] font-semibold text-portal-ink">{t(section.title)}</h2>
            </div>
            <p className="mt-1.5 mb-5 pl-[26px] text-[13px] leading-relaxed text-portal-sec">
              {t(section.blurb)}
            </p>

            <ul className="space-y-2">
              {mine.map((entry, i) => {
                const b = badge(entry, lang);
                const BadgeIcon = b.icon;
                /* Ce qui décide du bouton, c'est d'avoir un chemin de
                   branchement, pas la forme du secret. `setup === 'url'` seul
                   laissait Google Agenda et HubSpot affichés « disponible »
                   sans aucun bouton: deux intégrations natives, terminées côté
                   serveur, et injoignables depuis l'écran qui les annonce. */
                const stale = entry.connected && !!entry.needsReconnect;
                const canOpen = entry.transport !== 'planned' && entry.setup !== 'none' && (!entry.connected || stale);
                const oauth = entry.setup === 'oauth';
                const err = problem?.id === entry.id ? problem.text : null;

                return (
                  <motion.li
                    key={entry.id}
                    initial={{ opacity: 0, y: 6 }}
                    animate={{ opacity: 1, y: 0 }}
                    transition={{ delay: i * 0.03, duration: 0.25, ease: [0.23, 1, 0.32, 1] }}
                    /* La lecture en direct est la seule section qui change ce
                       que l'appelant ENTEND: elle est posée sur une surface
                       plus marquée, les deux autres restent en retrait. */
                    className={`rounded-2xl border px-4 py-3.5 ${
                      live
                        ? 'border-portal-line-strong bg-portal-raise'
                        : 'border-portal-line bg-portal-card'
                    }`}
                  >
                    <div className="flex items-start justify-between gap-4">
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium text-portal-ink">{entry.name}</p>
                        {entry.connected && entry.accountEmail && (
                          <p className="mt-0.5 truncate text-[12px] text-portal-sec" title={entry.accountEmail}>
                            {t('int.account')} <span className="text-portal-sec">{entry.accountEmail}</span>
                          </p>
                        )}
                        <p className="mt-1 text-[13px] leading-relaxed text-portal-sec">{entry.benefit}</p>
                        {stale && <p className="mt-1.5 text-[13px] leading-relaxed text-[#F59E0B]">{t('int.reconnectWhy')}</p>}
                      </div>
                      <span className={`shrink-0 inline-flex items-center gap-1.5 rounded-lg px-2 py-1 text-[12px] font-medium ${b.cls}`}>
                        <BadgeIcon className="w-3 h-3" />
                        {b.label}
                      </span>
                    </div>

                    {(canOpen || entry.connected) && (
                      <div className="mt-3 flex items-center gap-3">
                        {canOpen && opening !== entry.id && (
                          <button
                            /* Un tour OAuth n'a pas de champ à remplir: le
                               bouton part chez le fournisseur au lieu
                               d'ouvrir un formulaire vide. */
                            onClick={() => {
                              if (oauth) { connect(entry); return; }
                              setOpening(entry.id);
                              setSecret('');
                              setProblem(null);
                            }}
                            disabled={saving && oauth}
                            className="text-[13px] font-medium text-portal-ink hover:text-portal-ink disabled:opacity-40 transition-colors"
                          >
                            {oauth ? (saving ? t('int.openingGoogle') : t(stale ? 'int.reconnectName' : 'int.connectName', { name: entry.name })) : t('int.plug')}
                          </button>
                        )}
                        {entry.connected && !stale && (entry.id === GCAL || entry.id === OUTLOOK) && (
                          <button
                            onClick={() => testCalendar(entry)}
                            disabled={testing !== null}
                            className="text-[13px] font-medium text-portal-ink hover:text-portal-ink disabled:opacity-40 transition-colors"
                          >
                            {testing === entry.id ? t('int.testing') : t('int.test')}
                          </button>
                        )}
                        {entry.connected && (
                          <button
                            onClick={() => disconnect(entry)}
                            className="text-[13px] text-portal-sec hover:text-portal-ink transition-colors"
                          >
                            {t('int.unplug')}
                          </button>
                        )}
                      </div>
                    )}

                    {opening === entry.id && (
                      <div className="mt-3 space-y-2">
                        <label htmlFor={`secret-${entry.id}`} className="block text-[12px] text-portal-sec">
                          {entry.setup === 'apiKey'
                            ? t('int.apiKeyLabel', { name: entry.name })
                            : entry.transport === 'relay'
                              ? t('int.relayLabel', { name: entry.name })
                              : t('int.urlLabel')}
                        </label>
                        <div className="flex gap-2">
                          <input
                            id={`secret-${entry.id}`}
                            /* Une clé d'API est un secret: elle se masque, et
                               le gestionnaire de mots de passe la reconnaît. */
                            type={entry.setup === 'apiKey' ? 'password' : 'url'}
                            autoComplete={entry.setup === 'apiKey' ? 'off' : undefined}
                            value={secret}
                            onChange={e => setSecret(e.target.value)}
                            placeholder={entry.id === CALCOM ? t('bb.calcomKeyPh') : entry.setup === 'apiKey' ? 'pat-eu1-...' : 'https://hook.eu2.make.com/...'}
                            className="flex-1 min-w-0 rounded-xl border border-portal-line bg-portal-card px-3 py-2 text-[13px] text-portal-ink placeholder:text-portal-ter focus:outline-none transition-colors"
                          />
                          <button
                            onClick={() => connect(entry)}
                            disabled={saving || !secret.trim()}
                            className="shrink-0 rounded-full border border-portal-line-strong bg-transparent px-3.5 py-2 text-[13px] font-medium text-portal-ink disabled:opacity-40 hover:bg-portal-raise transition-colors"
                          >
                            {saving ? t('int.connecting') : t('int.connect')}
                          </button>
                          <button
                            onClick={() => { setOpening(null); setProblem(null); }}
                            aria-label={t('common.cancel')}
                            className="shrink-0 rounded-full border border-portal-line px-2 text-portal-sec hover:text-portal-ink transition-colors"
                          >
                            <X className="w-3.5 h-3.5" />
                          </button>
                        </div>
                        {entry.id === CALCOM && <p className="text-[11.5px] text-portal-sec">{t('bb.calcomKeyHint')}</p>}
                      </div>
                    )}

                    {entry.connected && BOOKING_BACKENDS.includes(entry.id) && (
                      <BookingEventTypePicker provider={entry.id as 'calendly' | 'cal-com'} />
                    )}

                    {err && <p className="mt-2 text-[12px] text-[#f87171]">{err}</p>}
                    {testOutcome?.id === entry.id && (
                      <p className={`mt-2 text-[12px] ${testOutcome.ok ? 'text-[#4ade80]' : 'text-[#f87171]'}`}>{testOutcome.text}</p>
                    )}
                  </motion.li>
                );
              })}
            </ul>
          </section>
        );
      })}

      <ApiKeysSection />

      <WebhooksSection />
    </div>
  );
}
