import { useEffect, useState, useCallback, useRef, useMemo } from 'react';
import { motion } from 'framer-motion';
import {
  Bot, PhoneForwarded, Phone, AlertCircle,
  Activity, Power, Globe, User, Clock, Shield, Calendar,
  Volume2, Languages, Building2, Settings,
  CheckCircle2, XCircle,
  BookOpen, Tag, HelpCircle, Clock3, Plus, X, CalendarDays, Megaphone,
} from '../../components/icons';
import api from '../../services/api';
import { DAYS, DEFAULT_HOURS, type WeekHours } from '../../utils/week-hours';
/* Le cache `liveData` vient de master, le carrousel vient d'ici: les deux se
   cumulent. CharacterPicker (la grille) n'est plus importé, c'est le carrousel
   qui a pris sa place dans le rendu. */
import { invalidateLive, fetchLive, peekLive } from '../../services/liveData';
import { type Character } from '../../components/client/CharacterPicker';
import CharacterCarousel from '../../components/v2/app/CharacterCarousel';
import KnowledgeGaps from '../../components/client/KnowledgeGaps';
import KnowledgeImport from '../../components/client/KnowledgeImport';
import { type CustomVoice } from '../../components/client/VoiceCloner';
import OwnNumber from '../../components/client/OwnNumber';
import ClosuresPanel, { Switch } from '../../components/client/ClosuresPanel';
import KnowledgeEntries from '../../components/client/KnowledgeEntries';
import { cardCls, ghostBtnCls } from '../../components/client/portal-classes';
import SmsAutomationSection from '../../components/client/SmsAutomationSection';
import { HubGroup, HubRow, HubPanel } from '../../components/client/SettingsHub';
import { transferAdvice, type ForwardingType } from '../../lib/forwarding-codes';
import { Link, useNavigate } from 'react-router-dom';
import { RECEPTIONIST_CHANGED } from '../../components/client/assistant-events';
import { usePortalT, type PortalKey } from '../../locales/portal';
import { WEEKDAYS } from '../../utils/month-grid';
import {
  INTEGRATIONS_CATALOG_URL, integrationBadge, type IntegrationEntry,
} from '../../components/client/integration-status';

/**
 * The endpoints this tab reads, as the cache knows them.
 *
 * Spelled out in one place because they have to match the strings the boot
 * warms exactly — a query string out of step is a cache miss, which is a
 * spinner.
 */
const RECEPTIONIST_KEYS = {
  overview: '/my-dashboard/overview',
  settings: '/my-dashboard/settings',
  gcal: '/my-dashboard/integrations/google-calendar/status',
  characters: '/my-dashboard/characters',
};

/** Les intégrations qui n'ont pas déjà leur propre carte sur cette page. */
const OTHER_INTEGRATIONS = ['outlook-calendar', 'hubspot'];

const inputCls = 'w-full px-3.5 py-2.5 text-[13px] rounded-xl border border-portal-line bg-portal-field text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';
const selectCls = 'w-full px-3.5 py-2.5 text-[13px] rounded-xl border border-portal-line bg-portal-field text-portal-ink focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';
const compactInputCls = 'h-9 px-3 text-[13px] rounded-lg border border-portal-line bg-portal-field text-portal-ink placeholder:text-portal-ter focus:outline-none focus:border-portal-focus transition-colors disabled:opacity-50';

interface KbItem { id: string; category: string; name: string; price: string; }
interface FaqEntry { q: string; a: string; }
/**
 * Ce que le serveur propose pour le métier du client.
 *
 * Le type est ici, le CONTENU vient de `/my-dashboard/settings`. C'est
 * volontaire: quatre tables de niches existaient déjà côté backend et ne
 * s'accordaient pas. En poser une cinquième dans le front aurait garanti qu'un
 * client voie les questions d'un métier et les présets d'un autre.
 */
interface KnowledgePresets {
  itemCategories: { v: string; l: string }[];
  fields: { id: string; label: string; placeholder: string; multiline?: boolean }[];
  faq: FaqEntry[];
}
const timeCls = 'block h-10 w-[128px] min-w-0 appearance-none rounded-xl border border-portal-line bg-portal-field px-3 text-center text-[13px] tabular-nums text-portal-ink [color-scheme:dark] focus:outline-none focus:border-portal-focus transition-colors';
/* Le modèle d'horaires est partagé avec le parcours guidé (`utils/week-hours`). */

/**
 * Pour AFFICHER le métier, pas pour le choisir: le choix est dans Paramètres,
 * qui porte la liste. Ici on ne fait que traduire la valeur enregistrée.
 */
const BUSINESS_TYPES = ['dental', 'medical', 'law', 'salon', 'restaurant', 'garage', 'hotel', 'home_services', 'other'];

const ITEM_CATEGORY_KEYS = ['service', 'menu', 'tarif', 'produit', 'prestation', 'autre'];

const newId = () => Math.random().toString(36).slice(2, 10);

const PERSONALITY_KEYS = ['warm', 'professional', 'casual', 'energetic', 'luxury', 'caring'];

/**
 * Une rangée du hub, et son panneau.
 *
 * C'était un accordéon. Sur un téléphone, ouvert, le contenu poussait tout ce
 * qui suit hors de l'écran et on perdait le fil entre le réglage modifié et la
 * liste parcourue; fermé, la page n'était que cinq titres empilés.
 *
 * L'argument d'origine tient toujours: la sauvegarde automatique est une seule
 * chose pour toute la page, et des sous-pages routées l'auraient coupée en
 * cinq. Le panneau le respecte, puisque c'est le MÊME arbre React — même état,
 * même sauvegarde — simplement posé au-dessus au lieu d'être déplié.
 */
function Section({ title, hint, icon, children, id, openId, setOpenId, right, chrome }: {
  title: string;
  hint?: string;
  icon: React.ElementType;
  color?: string;
  children: React.ReactNode;
  id: string;
  openId: string | null;
  setOpenId: (v: string | null) => void;
  right?: React.ReactNode;
  /** Voir `HubPanel`: `close` ne montre que l'enfant, avec une croix. */
  chrome?: 'header' | 'close';
}) {
  const open = openId === id;
  return (
    <>
      <HubRow title={title} hint={hint} icon={icon} right={right} onOpen={() => setOpenId(id)} />
      <HubPanel open={open} onClose={() => setOpenId(null)} title={title} hint={hint} chrome={chrome}>
        {children}
      </HubPanel>
    </>
  );
}

function Row({ l, v, c }: { l: string; v: string; c?: string }) {
  return (
    <div className="flex justify-between py-2 border-b border-portal-line last:border-0">
      <span className="text-[12px] text-portal-sec">{l}</span>
      <span className="text-[12px] font-semibold" style={{ color: c ?? '#F5F5F7' }}>{v}</span>
    </div>
  );
}

/**
 * Une intégration qui se branche en collant une URL.
 *
 * Slack, Zapier, Make et n8n n'ont pas d'OAuth: leur URL EST le secret. C'est
 * ce qui les rend brancharbles par le client tout seul, et c'est pourquoi
 * elles étaient les seules à mériter d'être ouvertes avant les autres.
 *
 * Le champ est de type `password`: cette URL donne le droit d'écrire dans le
 * canal Slack de l'entreprise, elle ne se laisse pas lire par-dessus l'épaule.
 */
function WebhookIntegration({
  icon: Icon, provider, name, desc, help, connected, onChanged,
}: {
  icon: React.ElementType;
  provider: string;
  name: string;
  desc: string;
  help: string;
  connected: { provider: string; syncStatus?: string; lastSync?: string | null }[];
  onChanged: () => void;
}) {
  const { t, locale } = usePortalT();
  const existing = connected.find(i => i.provider === provider);
  const [open, setOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  const connect = async () => {
    setBusy(true); setErr(null);
    try {
      await api.post(`/crm/integrations/${provider}/connect`, { config: { webhookUrl: url.trim() } });
      setUrl(''); setOpen(false);
      onChanged();
    } catch (e: any) {
      // Le message du serveur, pas un générique: c'est lui qui dit « HTTPS
      // obligatoire » ou « réseau interne », donc ce qu'il faut corriger.
      setErr(e?.response?.data?.error || t('rc.connectError'));
    } finally { setBusy(false); }
  };

  const disconnect = async () => {
    setBusy(true);
    try {
      await api.post(`/crm/integrations/${provider}/disconnect`);
      setErr(null);
      onChanged();
    } catch (e: any) {
      // L'état reste, et le client sait que rien n'a été déconnecté.
      setErr(e?.response?.data?.error || t('rc.disconnectError'));
    } finally { setBusy(false); }
  };

  return (
    <div className="rounded-xl border border-portal-line bg-portal-card p-4">
      <div className="flex items-center gap-3">
        <span className="flex h-9 w-9 flex-shrink-0 items-center justify-center rounded-lg bg-portal-raise">
          <Icon size={16} className="text-portal-ter" />
        </span>
        <div className="min-w-0 flex-1">
          <p className="text-sm font-medium text-portal-ink">{name}</p>
          <p className="text-[12px] text-portal-sec leading-snug">{desc}</p>
        </div>
        {existing ? (
          <button
            type="button" onClick={disconnect} disabled={busy}
            className="flex-shrink-0 rounded-lg px-3 py-1.5 text-[12px] font-medium text-portal-sec transition-colors hover:bg-portal-raise hover:text-portal-ink disabled:opacity-40"
          >
            {t('rc.disconnect')}
          </button>
        ) : (
          <button
            type="button" onClick={() => setOpen(o => !o)}
            aria-pressed={open}
            className="flex-shrink-0 rounded-full border border-portal-line-strong px-3 py-1.5 text-[12px] font-semibold text-portal-ink transition-colors hover:bg-portal-raise"
          >
            {open ? t('common.cancel') : t('rc.connect')}
          </button>
        )}
      </div>

      {existing && err && <p className="mt-2 text-[11px] text-red-400">{err}</p>}
      {existing && (
        /* La dernière synchro, parce qu'une intégration « connectée » qui
           n'a rien envoyé depuis trois jours n'est pas connectée. */
        <p className="mt-2 flex items-center gap-1.5 text-[12px] text-emerald-400">
          <CheckCircle2 size={12} aria-hidden="true" />
          {t('rc.connected')}
          <span className="text-portal-sec">
            {existing.lastSync
              ? t('rc.lastSync', { date: new Date(existing.lastSync).toLocaleDateString(locale) })
              : t('rc.firstSync')}
          </span>
        </p>
      )}

      {open && !existing && (
        <div className="mt-3 space-y-2">
          <input
            type="password" value={url} onChange={e => setUrl(e.target.value)}
            placeholder="https://…" autoComplete="off" className={compactInputCls + ' w-full'}
          />
          <p className="text-[12px] leading-snug text-portal-sec">{help}</p>
          {err && <p className="text-[12px] text-red-400">{err}</p>}
          <button
            type="button" onClick={connect} disabled={busy || !url.trim()}
            className="rounded-lg px-3 py-1.5 text-[12px] font-semibold disabled:opacity-40"
            style={{ background: '#F5F5F7', color: '#0B0B0D' }}
          >
            {busy ? t('rc.connecting') : t('rc.save')}
          </button>
        </div>
      )}
    </div>
  );
}

export default function ClientReceptionist() {
  const { t, lang, locale, date } = usePortalT();
  const navigate = useNavigate();
  const dayName = (i: number) => {
    const s = date(new Date(2024, 0, 1 + i), { weekday: 'long' });
    return s.charAt(0).toUpperCase() + s.slice(1);
  };
  const tones = PERSONALITY_KEYS.map(v => ({ v, l: t(`rc.tone.${v}` as PortalKey), d: t(`rc.tone.${v}.d` as PortalKey) }));
  const [overview, setOverview] = useState<any>(null);
  const [settings, setSettings] = useState<any>(null);
  // Held data means no spinner, on the very first render as much as on the
  // fetch below: a skeleton that flashes for one frame is still a flash.
  const [loading, setLoading] = useState(() => peekLive(RECEPTIONIST_KEYS.settings) === undefined);
  const hydrated = useRef(false);
  const skipAutosave = useRef(false);
  const [error, setError] = useState<string | null>(null);
  /* L'échec de l'enregistrement automatique. Il était avalé: le client
     modifiait un réglage, rien ne partait, et rien ne le lui disait. */
  const [saveError, setSaveError] = useState<string | null>(null);

  // Editable fields
  /* Lus, jamais écrits ici: ils se règlent dans Paramètres. Cette page en a
     encore besoin pour parler la bonne langue dans les aperçus de voix et pour
     savoir si la configuration de départ est complète. */
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [agentLanguage, setAgentLanguage] = useState('en');
  const [transferNumber, setTransferNumber] = useState('');
  /* QUAND l'agent a le droit de passer la main à un humain. À ne pas confondre
     avec `forwardingType`, qui décrit le renvoi configuré chez l'OPÉRATEUR,
     donc la façon dont les appels arrivent jusqu'à nous. */
  const [transferMode, setTransferMode] = useState<'always' | 'hours' | 'never'>('always');
  const [agentName, setAgentName] = useState('');
  const [forwardingType, setForwardingType] = useState('');
  /* « Mon téléphone d'abord »: les plages où l'appel est passé au numéro de
     transfert sans conversation. C'est le renvoi selon l'heure, décidé par
     Qwillio à l'arrivée de l'appel, puisque aucun opérateur mobile ne sait le
     faire. Les jours suivent `Date.getDay()`: 0 = dimanche. */
  const [humanFirst, setHumanFirst] = useState<{ enabled: boolean; days: number[]; from: string; to: string }>(
    { enabled: false, days: [1, 2, 3, 4, 5], from: '09:00', to: '17:00' },
  );
  const [googleCalendarId, setGoogleCalendarId] = useState('');
  // Google Calendar OAuth integration
  const [integrations, setIntegrations] = useState<{ provider: string; syncStatus?: string; lastSync?: string | null }[]>([]);
  /* Le catalogue, même source que la page Intégrations: c'est lui qui dit si
     Outlook ou HubSpot sont branchés, disponibles ou réellement à venir. */
  const [catalog, setCatalog] = useState<IntegrationEntry[] | null>(null);
  const [gcal, setGcal] = useState<{ connected: boolean; revoked?: boolean; upcoming?: { id: string; summary: string; start: string | null }[] } | null>(null);
  const [gcalBusy, setGcalBusy] = useState(false);
  /* Lue une fois au montage: elle n'est écrite qu'avant un départ vers Google,
     et la page est rechargée au retour. */
  const [gcalRedirectUri] = useState<string | null>(
    () => sessionStorage.getItem('gcalRedirectUri'),
  );
  // Knowledge base (stored inside vapiConfig JSON, exposed top-level)
  const [items, setItems] = useState<KbItem[]>([]);
  const [weekHours, setWeekHours] = useState<WeekHours>(DEFAULT_HOURS);
  /* La FAQ en paires, plus une zone de texte. Le serveur rend le texte que
     l'agent lit a partir de ces entrees: une seule source, et la mise en forme
     ne depend plus de la discipline du client a ecrire « Q : » puis « R : ». */
  const [faqEntries, setFaqEntries] = useState<FaqEntry[]>([]);
  /* Les champs nommes du metier, par identifiant de preset. */
  const [knowledge, setKnowledge] = useState<Record<string, string>>({});
  /* Ce que le serveur propose pour ce metier. Null tant que rien n'est charge:
     la page n'invente aucune liste de niches de son cote. */
  const [presets, setPresets] = useState<KnowledgePresets | null>(null);
  const [personalityPreset, setPersonalityPreset] = useState<string>('warm');
  const [characterId, setCharacterId] = useState<string>('marie');
  const [characters, setCharacters] = useState<Character[]>([]);
  const [customVoice, setCustomVoice] = useState<CustomVoice | null>(null);
  /* Un seul panneau ouvert à la fois, et AUCUN à l'arrivée.
   *
   * Cet état était initialisé à `'identite'` et mémorisé dans `localStorage`:
   * la page ouvrait donc un panneau dès qu'on y arrivait, quel que soit le
   * chemin emprunté pour venir. C'est ce qui faisait que l'onglet de la barre
   * du bas semblait mener droit à « Identité de l'agent » alors qu'il vise la
   * page. On arrive sur le hub, avec le chat: le reste se choisit. */
  const [openId, setOpenId] = useState<string | null>(null);
  useEffect(() => {
    // Reste des versions précédentes: sans ça, la clé traîne dans le
    // navigateur de ceux qui ont déjà ouvert la page.
    try { localStorage.removeItem('qw.receptionistSection'); } catch { /* sans conséquence */ }
  }, []);

  /* Les catégories du métier quand il y en a, la liste générique sinon. */
  const itemCategories = presets?.itemCategories?.length
    ? presets.itemCategories
    : ITEM_CATEGORY_KEYS.map(v => ({ v, l: t(`rc.cat.${v}` as PortalKey) }));

  /* On ne propose que ce qui n'est pas déjà là: reproposer une question que le
     client vient d'ajouter fait douter qu'elle ait été prise. */
  const suggestedFaq = useMemo(() => {
    const asked = new Set(faqEntries.map(e => e.q.trim().toLowerCase()));
    return (presets?.faq ?? []).filter(s => !asked.has(s.q.trim().toLowerCase()));
  }, [presets, faqEntries]);

  const selectedCharacter = useMemo<Character | null>(
    () => characters.find(c => c.id === characterId) || characters[0] || null,
    [characters, characterId],
  );

  const load = useCallback(async () => {
    setError(null);
    // Everything this tab needs was fetched while the launch animation played,
    // and is kept current in the background. Reading the cache first is what
    // makes coming back to the tab instant; the request behind it only corrects
    // what is already on screen.
    setLoading(peekLive(RECEPTIONIST_KEYS.settings) === undefined);
    try {
      const [ov, st, gc, ch] = await Promise.all([
        fetchLive<any>(RECEPTIONIST_KEYS.overview).then(data => ({ data })),
        fetchLive<any>(RECEPTIONIST_KEYS.settings).then(data => ({ data })).catch(() => ({ data: null })),
        fetchLive<any>(RECEPTIONIST_KEYS.gcal).then(data => ({ data })).catch(() => ({ data: { connected: false } })),
        fetchLive<any>(RECEPTIONIST_KEYS.characters).then(data => ({ data })).catch(() => ({ data: { characters: [] } })),
      ]);
      setCharacters(Array.isArray(ch.data?.characters) ? ch.data.characters : []);
      setGcal(gc.data);
      setOverview(ov.data);
      const s = st.data;
      setSettings(s);
      setBusinessName(s?.businessName || ov.data?.client?.businessName || '');
      setBusinessType(s?.businessType || '');
      setTransferNumber(s?.transferNumber || '');
      if (['always', 'hours', 'never'].includes(s?.transferMode)) setTransferMode(s.transferMode);
      if (s?.humanFirst && Array.isArray(s.humanFirst.days)) {
        setHumanFirst({
          enabled: s.humanFirst.enabled === true,
          days: s.humanFirst.days,
          from: s.humanFirst.from || '09:00',
          to: s.humanFirst.to || '17:00',
        });
      }
      setAgentName(s?.agentName || '');
      setAgentLanguage(s?.agentLanguage || 'en');
      setForwardingType(s?.forwardingType || '');
      setGoogleCalendarId(s?.googleCalendarId || '');
      // Items: stored as array; if backend still has the legacy string, ignore.
      const rawItems = Array.isArray(s?.items) ? s.items : [];
      setItems(rawItems.map((it: any) => ({
        id:       it.id || newId(),
        category: it.category || 'service',
        name:     it.name || '',
        price:    it.price || '',
      })));
      // Hours: object {day: {open, from, to}}
      if (s?.hours && typeof s.hours === 'object' && !Array.isArray(s.hours)) {
        setWeekHours({ ...DEFAULT_HOURS, ...s.hours });
      } else {
        setWeekHours(DEFAULT_HOURS);
      }
      setFaqEntries(Array.isArray(s?.faqEntries) ? s.faqEntries : []);
      setKnowledge(s?.knowledge && typeof s.knowledge === 'object' ? s.knowledge : {});
      setPresets(s?.knowledgePresets || null);
      setPersonalityPreset(s?.personalityPreset || 'warm');
      setCharacterId(s?.characterId || 'marie');
      setCustomVoice(s?.customVoice?.voiceId ? s.customVoice : null);
      // Values below come from the server → don't trigger an auto-save.
      hydrated.current = true;
      skipAutosave.current = true;
    } catch (err: any) {
      setError(err?.response?.data?.error || t('rc.loadError'));
    } finally {
      setLoading(false);
    }
  }, []);

  const loadIntegrations = useCallback(() => {
    api.get('/crm/integrations')
      .then(({ data }) => setIntegrations(Array.isArray(data) ? data : []))
      .catch(() => setIntegrations([]));
  }, []);

  useEffect(() => { load(); }, [load]);
  /* Le chat vit dans un panneau global: quand il change un réglage, la page
     ouverte derrière se relit au lieu de garder sa copie périmée. */
  useEffect(() => {
    const reload = () => { void load(); };
    window.addEventListener(RECEPTIONIST_CHANGED, reload);
    return () => window.removeEventListener(RECEPTIONIST_CHANGED, reload);
  }, [load]);
  /* Intégrations et Abonnement ont quitté cette page: un ancien lien (courriel,
     favori) qui les visait mène à leur page à eux. */
  useEffect(() => {
    const moved: Record<string, string> = { '#integrations': '/dashboard/integrations', '#abonnement': '/dashboard/billing' };
    const to = moved[window.location.hash];
    if (to && !new URLSearchParams(window.location.search).get('code')) navigate(to, { replace: true });
  }, [navigate]);
  useEffect(() => { loadIntegrations(); }, [loadIntegrations]);
  useEffect(() => {
    api.get(INTEGRATIONS_CATALOG_URL)
      .then(({ data }) => setCatalog(Array.isArray(data?.integrations) ? data.integrations : []))
      .catch(() => setCatalog([]));
  }, []);

  /* Le fragment de l'URL ouvre un panneau, pour qui en vise un explicitement
   * (`/dashboard/receptionist#integrations` depuis un email, par exemple). La
   * barre du bas, elle, ne porte plus de fragment: elle mène à la page.
   * On écoute `hashchange` parce qu'un même lien suivi deux fois ne change pas
   * de route: React Router ne rend rien, et sans cet écouteur le panneau
   * refermé ne se rouvrirait jamais. */
  useEffect(() => {
    const open = () => {
      const id = window.location.hash.replace('#', '');
      if (id) setOpenId(id);
    };
    open();
    window.addEventListener('hashchange', open);
    return () => window.removeEventListener('hashchange', open);
  }, []);

  /* Fermer le panneau efface le fragment.
     Sans ça, l'URL reste `#identite` panneau fermé: réappuyer sur l'onglet IA
     mène à la MÊME adresse, aucun événement n'est émis, et le panneau ne se
     rouvre jamais. `replaceState` plutôt que `location.hash = ''`: il ne
     déclenche pas `hashchange`, donc pas de boucle avec l'effet ci-dessus, et
     il n'ajoute pas une entrée dans l'historique à chaque fermeture. */
  useEffect(() => {
    if (openId === null && window.location.hash) {
      window.history.replaceState({}, '', window.location.pathname + window.location.search);
    }
  }, [openId]);

  // Google OAuth redirect lands back here with ?code=&state= — finish the handshake
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const code = params.get('code');
    const state = params.get('state');
    if (!code || !state) return;

    /* Les deux agendas reviennent sur CETTE page, parce que c'est l'adresse
       déclarée dans les deux consoles et qu'on ne veut pas en maintenir une
       seconde. Le préfixe du state dit lequel a la parole : présenter un code
       Outlook au contrôleur Google donnerait un refus incompréhensible, ou pire
       un échange contre le mauvais annuaire. */
    const estGoogle = state.startsWith('qwillio-gcal');
    const estOutlook = state.startsWith('qwillio-outlook');
    if (!estGoogle && !estOutlook) return;
    window.history.replaceState({}, '', window.location.pathname);
    setGcalBusy(true);
    const route = estOutlook ? 'outlook-calendar' : 'google-calendar';
    api.post(`/my-dashboard/integrations/${route}/callback`, { code, state })
      .then(() => {
        /* Le fournisseur ne revient QUE sur l'adresse déclarée dans sa console,
           et c'est celle-ci. Un client parti depuis « Intégrations » atterrissait
           donc sur la réceptionniste, agenda branché, sans rien qui le dise:
           il repartait chercher son bouton là où il l'avait laissé, et le
           trouvait inchangé. La page de départ est retenue avant le saut et
           rendue ici, plutôt que d'ajouter une seconde adresse de retour qui
           suppose un geste hors du dépôt. */
        const back = sessionStorage.getItem('gcalReturnTo');
        sessionStorage.removeItem('gcalReturnTo');
        if (back && back.startsWith('/dashboard/') && back !== window.location.pathname) {
          window.location.replace(back);
          return;
        }
        return load();
      })
      .catch(() => setError(estOutlook
        ? t('rc.outlookError')
        : t('rc.gcalError')))
      .finally(() => setGcalBusy(false));
  }, [load]);

  const connectGcal = async () => {
    setGcalBusy(true);
    try {
      const { data } = await api.get('/my-dashboard/integrations/google-calendar/auth-url');
      /* On retient l'adresse de retour AVANT de partir chez Google.
         Si Google refuse (`redirect_uri_mismatch`), il ne dit jamais quelle
         adresse a été envoyée, et le retour se fait sur sa page à lui: on ne
         peut plus rien afficher. Gardée ici, elle est lisible au retour. */
      if (data.redirectUri) sessionStorage.setItem('gcalRedirectUri', data.redirectUri);
      window.location.href = data.url;
    } catch {
      setError(t('rc.oauthMissing'));
      setGcalBusy(false);
    }
  };

  const disconnectGcal = async () => {
    setGcalBusy(true);
    try {
      await api.delete('/my-dashboard/integrations/google-calendar');
      setGcal({ connected: false });
    } catch {
      setError(t('rc.gcalDisconnectError'));
    } finally {
      setGcalBusy(false);
    }
  };

  // Scroll to #transfer (or any other section) when the URL includes a hash
  useEffect(() => {
    if (loading) return;
    const hash = window.location.hash.replace('#', '');
    if (!hash) return;
    // wait one frame so the DOM with the new markup is mounted
    requestAnimationFrame(() => {
      const el = document.getElementById(hash);
      if (el) el.scrollIntoView({ behavior: 'smooth', block: 'start' });
    });
  }, [loading]);

  const autoSave = useCallback(async () => {
    try {
      // Ce que cette page envoie, c'est ce qu'elle laisse modifier, et rien de
      // plus. L'entreprise (nom, métier, langue) et les coordonnées se règlent
      // dans Paramètres: les poster ici aussi ferait écraser, 900 ms après la
      // moindre frappe, ce que le client vient d'y saisir — par la copie que
      // cette page a chargée au montage. Une perte de données sans symptôme.
      await api.put('/my-dashboard/settings', {
        transferNumber, agentName, transferMode, humanFirst,
        forwardingType, googleCalendarId,
        items: items.filter(i => i.name.trim()),
        hours: weekHours,
        faqEntries,
        knowledge,
        personalityPreset,
        /* `personalityNotes` n'est PLUS envoyé: le champ a quitté cette page,
           et c'est l'assistant de configuration qui l'écrit. Le PUT est
           partiel — poster ici la copie chargée au montage écraserait, 900 ms
           après n'importe quelle frappe ailleurs, ce que le chat vient
           d'enregistrer. Les clés partent avec les champs, jamais après. */
        characterId,
        customVoice,
        /* `voiceMode` et `ttsProvider` ne sont PLUS envoyés: le sélecteur de
           moteur a quitté la fiche (le client ne choisit pas le modèle pour
           l'instant), et les clés partent avec les boutons, jamais après:
           le PUT est partiel, une copie chargée au montage écraserait un
           réglage posé ailleurs. */
      });
      // The dashboard is holding a copy of these settings, and it is wrong from
      // the instant this call returns.
      invalidateLive('/my-dashboard/');
      setSaveError(null);
    } catch (e: any) {
      // La prochaine modification retente; d'ici là, le client le sait.
      setSaveError(e?.response?.data?.error || t('rc.saveError'));
    }
  }, [transferNumber, agentName, transferMode, humanFirst, forwardingType, googleCalendarId,
      items, weekHours, faqEntries, knowledge, personalityPreset, characterId, customVoice]);

  // Auto-save: debounce after any edit. Skips the initial hydration from load()
  // so we never fire a redundant save on mount.
  useEffect(() => {
    if (!hydrated.current) return;
    if (skipAutosave.current) { skipAutosave.current = false; return; }
    const t = setTimeout(() => { void autoSave(); }, 900);
    return () => clearTimeout(t);
  }, [autoSave]);

  if (loading) return (
    /* Même largeur que la page chargée: à `max-w-3xl`, le squelette se
       recadrait au moment où le contenu arrivait, et la page sautait sous
       l'oeil du client. Signalé en revue. */
    /* MÊME largeur que la page chargée: sinon elle s'élargit d'un coup à la
       fin du chargement, sur un grand écran. */
    <div className="max-w-[1600px] space-y-4" aria-busy="true">
      <div className="space-y-2"><div className="h-6 w-48 rounded-lg bg-portal-raise animate-pulse" /><div className="h-4 w-64 rounded bg-portal-field animate-pulse" /></div>
      <div className="h-40 rounded-2xl bg-portal-field animate-pulse" />
      <div className="h-40 rounded-2xl bg-portal-field animate-pulse" />
    </div>
  );

  if (error) return (
    <div className="flex flex-col items-center justify-center py-20 text-center px-6">
      <AlertCircle className="w-10 h-10 text-[#EF4444] mb-3" />
      <p className="text-sm text-portal-sec">{error}</p>
      <button onClick={load} className="mt-4 px-4 py-2 rounded-full border border-portal-line-strong bg-transparent text-portal-ink text-sm hover:bg-portal-raise transition-colors">{t('common.retry')}</button>
    </div>
  );

  const client = overview?.client || {};
  const status = client.subscriptionStatus || 'active';
  const isPaused = status === 'paused';
  const isActive = status === 'active' || status === 'trialing';
  const phone = client.vapiPhoneNumber || settings?.vapiPhoneNumber;
  const fwdStatus = settings?.forwardingStatus;
  const fwdVerified = settings?.forwardingVerifiedAt;
  /* `forwardingType` est un `string` libre côté état: la table d'aide couvre
     les cinq valeurs connues et retombe sur la plus exigeante pour tout le
     reste, donc un transtypage ici ne cache aucun cas. */
  const advice = transferAdvice(forwardingType as ForwardingType, transferNumber.trim().length > 0);
  const quota = overview?.minutes?.quota || settings?.monthlyMinutesQuota || 0;
  const used = overview?.minutes?.used || 0;
  // `planType` is a lowercase key ('starter'); shown to a customer it becomes
  // a name. One formatting, used by both the header and the Abonnement row.
  const planName = (() => {
    const k = client.planType || 'starter';
    return k.charAt(0).toUpperCase() + k.slice(1);
  })();

  return (
    /* Une page de RÉGLAGES, rangée dans Paramètres (demande du 21/12/2026:
       « plus simple, pas de doublon »). Le chat n'y vit plus: il s'ouvre de
       partout, depuis la barre du bas ou la bulle en coin
       (`ClientAssistantPanel`). Intégrations et Abonnement ont quitté la page,
       ils ont chacun la leur dans Paramètres. */
    <div className="max-w-[760px] pb-2">
      {saveError && (
        <div role="alert" className="mb-4 flex items-start gap-2 rounded-xl border border-red-500/20 bg-red-500/[0.06] px-4 py-3 text-[12.5px] text-red-300">
          <AlertCircle size={14} className="mt-0.5 flex-shrink-0" aria-hidden="true" />
          <span>{saveError}</span>
        </div>
      )}
      {/* Le titre de la page est dans l'entête du portail; celui-ci sert aux
          lecteurs d'écran. */}
      <h1 className="max-md:sr-only mb-6 text-[22px] font-semibold tracking-tight text-portal-ink">{t('nav.receptionist')}</h1>
      <div>
      <div className="space-y-4">

      {/* Le numéro en attente d'attribution, seul état qui n'existe nulle
          part ailleurs. */}
      <div className="space-y-3">
        {!phone && (
          <motion.div initial={{ opacity: 0, y: 10 }} animate={{ opacity: 1, y: 0 }} transition={{ delay: 0.05 }}
            className="flex items-center gap-2 rounded-2xl border border-portal-line bg-portal-card px-4 py-3">
            <AlertCircle size={13} className="text-amber-400 flex-shrink-0" />
            <p className="text-[12px] text-portal-sec">{t('rc.numberPending')}</p>
          </motion.div>
        )}

        {/* La rangée « Transfert d'appel » à elle seule est partie: elle
            occupait une bande entière pour un mot et une pastille. L'état vit
            désormais sur la ligne du numéro, à gauche de l'icône « copier »
            (retour utilisateur) — c'est là qu'on le cherche, puisque c'est le
            même sujet. */}
      </div>

      {/* Des rangées groupées, comme la page Paramètres: l'agent d'abord, ce
          qu'il fait des appels ensuite, le compte à la fin. Trois groupes de
          deux, deux et une: on lit une intention par groupe au lieu de cinq
          titres à la file. */}
      <HubGroup label={t('rc.grp.agent')}>
      {/* En TÊTE du groupe, avant même l'identité de l'agent: tant que ce
          numéro n'est pas déclaré, le renvoi d'appel ne peut pas être
          reconnu, et le client n'a qu'une ligne qu'il ne peut souvent même
          pas composer depuis son pays. Régler la voix d'une réceptionniste
          que personne ne peut joindre vient après. */}
      <Section title={t('rc.sec.number')} hint={t('rc.sec.number.h')} id="mon-numero" openId={openId} setOpenId={setOpenId} icon={Phone}>
        <OwnNumber isFr={agentLanguage !== 'en'} />
      </Section>
      {/* Carte seule (demande utilisateur): la fiche du personnage EST le
          panneau. L'entête, le titre, la flèche et le fond autour la faisaient
          lire comme une page dans une page; il ne reste que la carte grise et
          une croix. */}
      <Section title={t('rc.sec.identity')} hint={t('rc.sec.identity.h')} id="identite" openId={openId} setOpenId={setOpenId} icon={Bot} chrome="close">
        {/* Le champ « Nom de l'agent », le rappel entreprise/métier/langue et
            le titre du personnage sont partis (demande utilisateur). Chacun
            disait deux fois la même chose: le nom se change au crayon, sur le
            carrousel, à côté du visage qui le porte; l'entreprise et la langue
            s'éditent dans Paramètres, qui en est la source; et un carrousel de
            visages n'a pas besoin qu'on annonce que ce sont des visages. */}

        {/* —— Personnage (voix + personnalité) —— */}
        {characters.length > 0 && (
          <div>
            {/* Carrousel plutôt que grille (demande utilisateur): un visage à la
                fois, son nom au-dessus, sa voix en dessous, écoute et crayon à
                portée. Le crayon ouvre le menu en verre, qui porte à la fois
                les personnages et les voix ElevenLabs à jour, avec recherche et
                filtres. `VoicePicker`, qui doublait ce rôle sous la grille,
                disparaît: c'était deux listes pour un seul choix. */}
            <CharacterCarousel
              characters={characters}
              value={characterId}
              agentName={agentName}
              onAgentName={setAgentName}
              // The character carries a tone of its own; selecting one applies
              // it, and the tone buttons below stay available to override it.
              onChange={id => {
                const c = characters.find(x => x.id === id);
                setCharacterId(id);
                if (c) setPersonalityPreset(c.personaKey);
              }}
              isFr={agentLanguage !== 'en'}
              override={customVoice}
              onOverride={setCustomVoice}
              /* Le ton se règle DANS la fiche, sous le visage: c'est là qu'il
                 est décrit, et il n'a plus de section à lui. */
              toneId={personalityPreset}
              onTone={setPersonalityPreset}
              tones={tones}
            />

          </div>
        )}

      </Section>

      {/* —— Connaissances IA — items list + week schedule —— */}
      <Section title={t('rc.sec.kb')} hint={t('rc.sec.kb.h')} id="connaissances" openId={openId} setOpenId={setOpenId} icon={BookOpen}>
        <p className="text-[12px] text-portal-sec mb-5 leading-relaxed">
          {t('rc.kb.intro')}
        </p>

        {/* En TÊTE de la section, avant les champs à remplir de tête.
            Ce bloc porte les questions de vrais appelants: elles valent mieux
            que tout ce qu'on peut deviner en regardant un formulaire vide, et
            elles ne se voient qu'ici. Sous la FAQ, elles seraient sous trois
            écrans de champs. Il ne s'affiche pas quand il n'y a rien. */}
        <KnowledgeGaps />

        {/* Les propositions lues sur le site ou un document remplissent les
            champs de CETTE page; la sauvegarde habituelle les enregistre. */}
        <KnowledgeImport
          current={knowledge}
          onApply={({ fields, items: imported, faq }) => {
            if (fields.length) setKnowledge(k => ({ ...k, ...Object.fromEntries(fields.map(f => [f.id, f.value])) }));
            if (imported.length) setItems(prev => [
              ...prev,
              ...imported
                .filter(r => !prev.some(p => p.name.trim().toLowerCase() === r.name.trim().toLowerCase()))
                .map(r => ({ id: newId(), category: r.category, name: r.name, price: r.price })),
            ]);
            if (faq.length) setFaqEntries(prev => [
              ...prev,
              ...faq
                .filter(e => !prev.some(p => p.q.trim().toLowerCase() === e.q.trim().toLowerCase()))
                .map(e => ({ q: e.q, a: e.a })),
            ]);
          }}
        />

        {/* —— Services / Menu / Tarifs —— */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-3">
            <label className="flex items-center gap-2 text-[12px] font-medium text-portal-sec">
              {t('rc.kb.items')}
            </label>
            <span className="text-[12px] text-portal-sec">{items.length === 1 ? t('rc.kb.itemsOne') : t('rc.kb.itemsMany', { n: items.length })}</span>
          </div>

          {items.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-portal-line p-5 text-center">
              <p className="text-[12px] text-portal-sec">{t('rc.kb.noItems')}</p>
            </div>
          ) : (
            /* Une rangée par ligne de carte, comme partout: le nom sur toute la
               largeur, la catégorie dessous, le prix à droite. En trois champs
               côte à côte, « Chicken Wings barbecue » et « Menus et formules »
               étaient coupés sur téléphone. */
            <ul className={`${cardCls} divide-y divide-portal-line`}>
              {items.map(it => (
                <li key={it.id} className="flex items-center gap-2 py-2.5 pl-4 pr-2">
                  <div className="min-w-0 flex-1">
                    <input
                      data-compact
                      value={it.name}
                      onChange={e => setItems(arr => arr.map(x => x.id === it.id ? { ...x, name: e.target.value } : x))}
                      placeholder={t('rc.kb.namePh')}
                      aria-label={t('rc.kb.namePh')}
                      className="-ml-2 block h-7 w-full rounded-lg bg-transparent px-2 text-[13px] font-medium text-portal-ink placeholder:text-portal-ter transition-colors hover:bg-portal-field focus:bg-portal-field focus:outline-none"
                    />
                    <select
                      data-compact
                      value={it.category}
                      onChange={e => setItems(arr => arr.map(x => x.id === it.id ? { ...x, category: e.target.value } : x))}
                      aria-label={it.name}
                      className="block h-6 max-w-full truncate text-[12px] text-portal-sec focus:outline-none"
                      style={{ background: 'none', border: 0, padding: 0, color: '#A1A1A8' }}
                    >
                      {itemCategories.map(c => <option key={c.v} value={c.v}>{c.l}</option>)}
                    </select>
                  </div>
                  <input
                    value={it.price}
                    onChange={e => setItems(arr => arr.map(x => x.id === it.id ? { ...x, price: e.target.value } : x))}
                    placeholder={t('rc.kb.pricePh')}
                    aria-label={t('rc.kb.pricePh')}
                    className="h-9 w-[92px] flex-shrink-0 rounded-lg bg-transparent px-2 text-right text-[13px] tabular-nums text-portal-ink placeholder:text-portal-ter transition-colors hover:bg-portal-field focus:bg-portal-field focus:outline-none"
                  />
                  <button
                    type="button"
                    onClick={() => setItems(arr => arr.filter(x => x.id !== it.id))}
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-portal-sec transition-colors hover:bg-red-500/[0.08] hover:text-red-400 active:scale-[0.97]"
                    aria-label={t('rc.kb.delete')}
                    title={t('rc.kb.delete')}
                  >
                    <X size={14} />
                  </button>
                </li>
              ))}
            </ul>
          )}

          <button
            type="button"
            onClick={() => setItems(arr => [...arr, { id: newId(), category: 'service', name: '', price: '' }])}
            className={`mt-3 ${ghostBtnCls}`}
          >
            <Plus size={13} /> {t('rc.kb.addItem')}
          </button>
        </div>

        {/* —— Horaires hebdomadaires —— */}
        <div className="mb-6">
          <label className="flex items-center gap-2 text-[12px] font-medium text-portal-sec mb-3">
            {t('rc.kb.hours')}
          </label>
          <div className="rounded-2xl border border-portal-line bg-portal-card overflow-hidden divide-y divide-portal-line">
            {DAYS.map((d, di) => {
              const h = weekHours[d.k];
              return (
                /* Une ligne par jour: le nom et l'interrupteur, puis la plage
                   (sous le nom sur téléphone, à côté sur poste). Les champs
                   d'heure ont une largeur FIXE et `appearance-none`: en
                   douze colonnes ils étaient coupés sur iPhone (« 09: »). */
                <div key={d.k} className="grid grid-cols-[1fr_auto] items-center gap-x-3 gap-y-2 px-4 py-3 sm:grid-cols-[110px_auto_1fr]">
                  <span className="text-[13.5px] font-medium text-portal-ink">{dayName(di)}</span>
                  <Switch
                    checked={h.open}
                    label={`${dayName(di)}: ${h.open ? t('rc.kb.open') : t('rc.kb.closed')}`}
                    onChange={v => setWeekHours(w => ({ ...w, [d.k]: { ...w[d.k], open: v } }))}
                  />
                  <div className="col-span-2 flex items-center gap-2 sm:col-span-1 sm:justify-end">
                    {h.open ? (
                      <>
                        <input
                          type="time"
                          aria-label={`${dayName(di)}: ${t('rc.kb.open')}`}
                          value={h.from}
                          onChange={e => setWeekHours(w => ({ ...w, [d.k]: { ...w[d.k], from: e.target.value } }))}
                          className={timeCls}
                        />
                        <span className="text-portal-sec" aria-hidden="true">–</span>
                        <input
                          type="time"
                          aria-label={`${dayName(di)}: ${t('rc.kb.closed')}`}
                          value={h.to}
                          onChange={e => setWeekHours(w => ({ ...w, [d.k]: { ...w[d.k], to: e.target.value } }))}
                          className={timeCls}
                        />
                      </>
                    ) : (
                      <span className="text-[13px] text-portal-sec">{t('rc.kb.closed')}</span>
                    )}
                  </div>
                </div>
              );
            })}
          </div>
        </div>

        {/* —— Ce que votre métier doit préciser ——

            Des champs NOMMÉS, et non le pavé de texte libre d'avant. La zone
            libre demandait au client de deviner ce que sa réceptionniste avait
            besoin de savoir; ici la question est posée. La liste vient du
            serveur, résolue depuis son métier: la page ne porte aucune liste de
            niches, et ne peut donc pas diverger de celle du backend. */}
        {presets?.fields?.length ? (
          <div className="mb-6">
            <label className="flex items-center gap-2 text-[12px] font-medium text-portal-sec mb-1">
              {t('rc.kb.details', { what: businessType ? (lang === 'fr' ? `« ${BUSINESS_TYPES.includes(businessType) ? t(`rc.biz.${businessType}` as PortalKey) : businessType} »` : BUSINESS_TYPES.includes(businessType) ? t(`rc.biz.${businessType}` as PortalKey) : businessType) : t('rc.kb.trade') })}
            </label>
            <p className="text-[12px] text-portal-sec mb-3 leading-relaxed">
              {t('rc.kb.detailsHint')}
            </p>
            <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
              {presets.fields.map(f => (
                <div key={f.id} className={f.multiline ? 'md:col-span-2' : undefined}>
                  <label className="text-[12px] font-medium text-portal-sec mb-1.5 block">{f.label}</label>
                  {f.multiline ? (
                    <textarea
                      value={knowledge[f.id] ?? ''}
                      onChange={e => setKnowledge(k => ({ ...k, [f.id]: e.target.value }))}
                      rows={2} placeholder={f.placeholder}
                      className={`${inputCls} resize-y leading-relaxed`}
                    />
                  ) : (
                    <input
                      type="text"
                      value={knowledge[f.id] ?? ''}
                      onChange={e => setKnowledge(k => ({ ...k, [f.id]: e.target.value }))}
                      placeholder={f.placeholder}
                      className={inputCls}
                    />
                  )}
                </div>
              ))}
            </div>
          </div>
        ) : null}

        {/* —— FAQ —— */}
        <div className="mb-6">
          <div className="flex items-center justify-between mb-2">
            <label className="flex items-center gap-2 text-[12px] font-medium text-portal-sec">
              FAQ
            </label>
            <span className="text-[12px] text-portal-sec">{faqEntries.length === 1 ? t('rc.kb.questionsOne') : t('rc.kb.questionsMany', { n: faqEntries.length })}</span>
          </div>
          <p className="text-[12px] text-portal-sec mb-3 leading-relaxed">
            {t('rc.kb.faqHint')}
          </p>

          {faqEntries.length === 0 ? (
            <div className="rounded-2xl border border-dashed border-portal-line p-5 text-center">
              <p className="text-[12px] text-portal-sec">{t('rc.kb.noFaq')}</p>
            </div>
          ) : (
          <ul className={`${cardCls} divide-y divide-portal-line`}>
            {faqEntries.map((entry, i) => (
              <li key={i} className="py-3 pl-4 pr-2">
                <div className="flex items-center gap-2">
                  <input
                    type="text"
                    value={entry.q}
                    onChange={e => setFaqEntries(list => list.map((x, j) => j === i ? { ...x, q: e.target.value } : x))}
                    placeholder={t('rc.kb.qPh')}
                    className={`${inputCls} font-medium`}
                  />
                  <button
                    type="button"
                    onClick={() => setFaqEntries(list => list.filter((_, j) => j !== i))}
                    aria-label={t('rc.kb.deleteQ', { q: entry.q || t('rc.kb.untitled') })}
                    className="flex h-10 w-10 flex-shrink-0 items-center justify-center rounded-full text-portal-sec transition-colors hover:bg-red-500/[0.08] hover:text-red-400 active:scale-[0.97]"
                  >
                    <X size={14} />
                  </button>
                </div>
                <textarea
                  value={entry.a}
                  onChange={e => setFaqEntries(list => list.map((x, j) => j === i ? { ...x, a: e.target.value } : x))}
                  rows={2}
                  placeholder={t('rc.kb.aPh')}
                  className={`${inputCls} mt-2 block !w-[calc(100%-48px)] resize-y leading-relaxed`}
                />
              </li>
            ))}
          </ul>
          )}

          <button
            type="button"
            onClick={() => setFaqEntries(list => [...list, { q: '', a: '' }])}
            className={`mt-3 ${ghostBtnCls}`}
          >
            <Plus size={13} /> {t('rc.kb.addQ')}
          </button>

          {/* Les suggestions du métier. Elles arrivent avec une réponse par
              défaut plausible, que le client corrige: partir d'une phrase à
              rectifier demande moins que partir d'un champ vide. */}
          {suggestedFaq.length > 0 && (
            <div className="mt-4">
              <p className="text-[12px] text-portal-sec mb-2">{t('rc.kb.suggestions')}</p>
              <div className="flex flex-wrap gap-1.5">
                {suggestedFaq.map(s => (
                  <button
                    key={s.q}
                    type="button"
                    onClick={() => setFaqEntries(list => [...list, { q: s.q, a: s.a }])}
                    className="flex items-center gap-1 px-3 py-1.5 text-left text-[12px] rounded-full text-portal-sec border border-portal-line hover:bg-portal-raise hover:text-portal-ink transition-colors"
                  >
                    <Plus size={11} /> {s.q}
                  </button>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Les fiches détaillées (personnel, règles, réponses longues): elles
            vivaient dans Compte sous le même nom de « base de connaissance »
            (21/12/2026). Un seul endroit répond désormais à « que sait mon
            agent ? ». */}
        <div className="mt-8 border-t border-portal-line pt-6">
          <p className="flex items-center gap-1.5 text-[12px] font-medium text-portal-sec mb-3">
            {t('rc.kb.entries')}
          </p>
          <KnowledgeEntries businessType={businessType} />
        </div>
      </Section>

      {/* Fermetures et congés: c'était une page à part dans Paramètres,
          loin des horaires qu'elles corrigent (21/12/2026). Elles vivent
          maintenant juste sous la base de connaissances, qui porte les
          horaires de la semaine. */}
      <Section title={t('closures.title')} hint={t('rc.sec.closures.h')} id="fermetures" openId={openId} setOpenId={setOpenId} icon={CalendarDays}>
        <ClosuresPanel />
      </Section>

      </HubGroup>

      {/* —— Transfert d'appel —— */}
      <HubGroup label={t('rc.grp.calls')}>
      <div id="transfer" style={{ scrollMarginTop: 80 }}>
      <Section title={t('rc.sec.transfer')} hint={t('rc.sec.transfer.h')} id="transfert" openId={openId} setOpenId={setOpenId} icon={PhoneForwarded}>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div>
            {/* Le `htmlFor` n'est pas décoratif: sans lui le lecteur d'écran ne
                sait pas nommer ce champ, et Playwright ne peut le viser que par
                son texte d'exemple. C'est ce qui a cassé deux tests quand ce
                texte est passé du format américain au format belge. */}
            <label htmlFor="transferNumber" className="text-xs text-portal-sec mb-1.5 block">{t('rc.tr.number')}</label>
            <input id="transferNumber" type="tel" value={transferNumber} onChange={e => setTransferNumber(e.target.value)}
              placeholder="+32 470 12 34 56" className={inputCls} />
            {/* Deux lignes, et jamais une de plus: ce qui ARRIVE à l'appel, puis
                pourquoi la ligne qui renvoie ne peut pas être la cible. Le refus
                de boucle dit déjà la seconde, mais il la dit après la saisie,
                donc trop tard pour éviter l'aller-retour.
                Pas d'animation au changement: du texte d'aide qui fond se lit
                plus mal, et ce changement n'a ni continuité spatiale ni
                rétroaction à porter. */}
            <p className="text-[12px] text-portal-sec mt-1">{advice.effect}</p>
            <p className="text-[12px] text-portal-sec/80 mt-1">{advice.constraint}</p>
          </div>
          <div>
            <label className="text-xs text-portal-sec mb-1.5 block">{t('rc.tr.type')}</label>
            <select value={forwardingType} onChange={e => setForwardingType(e.target.value)} className={selectCls}>
              <option value="">{t('rc.tr.auto')}</option>
              <option value="unconditional">{t('rc.tr.unconditional')}</option>
              <option value="busy">{t('rc.tr.busy')}</option>
              <option value="no_answer">{t('rc.tr.noAnswer')}</option>
              <option value="scheduled">{t('rc.tr.scheduled')}</option>
            </select>
            <p className="text-[12px] text-portal-sec mt-1">{t('rc.tr.typeHint')}</p>
          </div>
        </div>

        {/* QUAND l'agent passe la main, ce qui n'est pas la même question que
            le renvoi ci-dessus: l'un dit comment l'appel ARRIVE, l'autre ce que
            l'agent en fait. Les deux libellés disaient la seconde chose. */}
        <div className="mt-4">
          <label className="text-xs text-portal-sec mb-1.5 block">{t('rc.tr.when')}</label>
          <div className="flex flex-wrap gap-2">
            {([
              { key: 'always' as const, label: t('rc.tr.always'), hint: t('rc.tr.always.h') },
              { key: 'hours' as const, label: t('rc.tr.hours'), hint: t('rc.tr.hours.h') },
              { key: 'never' as const, label: t('rc.tr.never'), hint: t('rc.tr.never.h') },
            ]).map(opt => (
              <button
                key={opt.key}
                type="button"
                onClick={() => setTransferMode(opt.key)}
                aria-pressed={transferMode === opt.key}
                className={`h-9 px-4 rounded-xl text-[12.5px] font-medium transition-colors border ${
                  transferMode === opt.key
                    ? 'bg-portal-raise text-portal-ink border-portal-line-strong'
                    : 'bg-portal-field text-portal-sec border-transparent hover:text-portal-ink'
                }`}
                >
                {opt.label}
              </button>
            ))}
          </div>
          <p className="text-[12px] text-portal-sec mt-2">
            {transferMode === 'always' && t('rc.tr.alwaysNote')}
            {transferMode === 'hours' && t('rc.tr.hoursNote')}
            {transferMode === 'never' && t('rc.tr.neverNote')}
          </p>
        </div>
        {/* QUI DÉCROCHE EN PREMIER, selon l'heure. Troisième question de cette
            section, et la seule qui dépende de l'horloge: le renvoi dit comment
            l'appel arrive, le bouton du dessus quand l'IA passe la main, celui-ci
            quand elle ne décroche pas du tout. */}
        <div className="mt-5 pt-5 border-t border-portal-line">
          <div className="flex items-start justify-between gap-4">
            <div className="min-w-0">
              <p className="text-xs text-portal-ink font-medium">{t('rc.hf.title')}</p>
              <p className="text-[12px] text-portal-sec mt-1 leading-relaxed">
                {t('rc.hf.desc')}
              </p>
            </div>
            <Switch
              checked={humanFirst.enabled}
              label={t('rc.hf.title')}
              onChange={v => setHumanFirst(h => ({ ...h, enabled: v }))}
            />
          </div>

          {humanFirst.enabled && (
            <div className="mt-4 space-y-4">
              <div>
                <p className="text-xs text-portal-sec mb-1.5">{t('rc.hf.days')}</p>
                <div className="flex flex-wrap gap-1.5">
                  {([1, 2, 3, 4, 5, 6, 0] as const).map((day, wi) => {
                    const label = WEEKDAYS[lang][wi];
                    const on = humanFirst.days.includes(day);
                    return (
                      <button
                        key={day}
                        type="button"
                        aria-pressed={on}
                        onClick={() => setHumanFirst(h => ({
                          ...h,
                          days: on ? h.days.filter(d => d !== day) : [...h.days, day].sort((a, b) => a - b),
                        }))}
                        className={`h-9 px-3.5 rounded-xl text-[12.5px] font-medium transition-colors border ${
                          on
                            ? 'bg-portal-raise text-portal-ink border-portal-line-strong'
                            : 'bg-portal-field text-portal-sec border-transparent hover:text-portal-ink'
                        }`}
                      >
                        {label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="grid grid-cols-2 gap-4 max-w-[320px]">
                <div>
                  <label htmlFor="humanFirstFrom" className="text-xs text-portal-sec mb-1.5 block">{t('rc.hf.from')}</label>
                  <input id="humanFirstFrom" type="time" value={humanFirst.from}
                    onChange={e => setHumanFirst(h => ({ ...h, from: e.target.value }))}
                    className={inputCls} style={{ colorScheme: 'dark' }} />
                </div>
                <div>
                  <label htmlFor="humanFirstTo" className="text-xs text-portal-sec mb-1.5 block">{t('rc.hf.to')}</label>
                  <input id="humanFirstTo" type="time" value={humanFirst.to}
                    onChange={e => setHumanFirst(h => ({ ...h, to: e.target.value }))}
                    className={inputCls} style={{ colorScheme: 'dark' }} />
                </div>
              </div>

              {/* Ce qui empêche la plage de s'appliquer, dit avant le premier appel
                  plutôt que découvert quand le téléphone ne sonne pas. */}
              {humanFirst.days.length === 0 || humanFirst.from === humanFirst.to || !humanFirst.from || !humanFirst.to ? (
                <p className="text-[12px] text-amber-300/90 leading-relaxed">
                  {t('rc.hf.incomplete')}
                </p>
              ) : !transferNumber.trim() ? (
                <p className="text-[12px] text-amber-300/90 leading-relaxed">
                  {t('rc.hf.noNumber')}
                </p>
              ) : (
                <p className="text-[12px] text-portal-sec leading-relaxed">
                  {t('rc.hf.note')}
                </p>
              )}
            </div>
          )}
        </div>

        {fwdVerified && transferNumber && (
          <div className="mt-3 flex items-center gap-2 px-3 py-2 rounded-lg bg-emerald-400/5 border border-emerald-400/15">
            <CheckCircle2 size={14} className="text-emerald-400" />
            <span className="text-xs text-emerald-400">{t('rc.tr.verified', { date: new Date(fwdVerified).toLocaleDateString(locale) })}</span>
          </div>
        )}
      </Section>
      </div>

      {/* Rappels de rendez-vous, demandes d'avis et relances: ce que la
          réceptionniste ENVOIE après un appel. C'était une section de Compte,
          loin de tout ce qui décrit son travail (21/12/2026). */}
      <Section title={t('sa.section')} hint={t('rc.sec.sms.h')} id="rappels-avis" openId={openId} setOpenId={setOpenId} icon={Megaphone}>
        <SmsAutomationSection />
      </Section>

      {/* La section « Coordonnées » est partie dans Paramètres, avec l'identité
          de l'entreprise: adresse, ville, code postal et téléphone de contact
          décrivent le client, et n'avaient rien à faire au milieu des réglages
          de sa réceptionniste. */}

      </HubGroup>


      {/* Le pavé « Besoin d'aide ? » est parti (demande utilisateur). Il
          invitait à écrire au support pour changer la voix et le script, deux
          choses que la page fait elle-même désormais: le carrousel choisit la
          voix, le chat modifie le script en parlant. Il renvoyait donc vers
          nous pour ce qui est à portée de clic, et le mot « VAPI » nommait au
          client un fournisseur dont il n'a pas à connaître l'existence.
          Le Support reste dans le menu, à sa place. */}
      </div>
      </div>
    </div>
  );
}
