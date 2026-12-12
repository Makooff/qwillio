import { useState, useEffect, useCallback, useRef } from 'react';
import { Link } from 'react-router-dom';
import { useToast } from '../../hooks/useToast';
import ToastContainer from '../../components/ui/Toast';
import { motion, AnimatePresence } from 'framer-motion';
import {
  User, Lock, Check, Bell, LogOut, Eye, EyeOff, ChevronRight,
  CreditCard, Bot, HelpCircle, Sparkles, Shield, Globe,
  Building2, MapPin, BookOpen, Clock, Plus, Pencil, Trash2, X, AlertTriangle,
  ShieldCheck,
  LucideIcon,
} from '../../components/icons';
import { useAuthStore } from '../../stores/authStore';
import api from '../../services/api';
import { fetchLive, invalidateLive } from '../../services/liveData';
import { usePortalT, type PortalKey, type PortalLang } from '../../locales/portal';
import { useLang } from '../../stores/langStore';
import { NEW_PASSWORD_MIN } from '../../lib/passwordRule';
import SmsAutomationSection from '../../components/client/SmsAutomationSection';
import CallerLanguagesControl from '../../components/client/CallerLanguagesControl';

const C = {
  bg:       '#0A0A0C',
  panel:    'rgba(255,255,255,0.03)',
  border:   'rgba(255,255,255,0.07)',
  borderHi: 'rgba(255,255,255,0.12)',
  text:     '#F5F5F7',
  textSec:  '#A1A1A8',
  textTer:  '#6B6B75',
  accent:   '#7349fe',
  ok:       '#22C55E',
  bad:      '#EF4444',
};

const inputCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-q2-carbon text-[#F5F5F7] placeholder-[#6B6B75] focus:outline-none focus:border-q2-smoke-d transition-colors disabled:opacity-50';

// ── Building blocks ─────────────────────────────────────────────────────────

interface CardProps {
  children: React.ReactNode;
  className?: string;
}

function Card({ children, className = '' }: CardProps) {
  return (
    <div className={`rounded-2xl border overflow-hidden ${className}`} style={{ background: C.panel, borderColor: C.border }}>
      {children}
    </div>
  );
}

interface SectionHeadProps {
  title: string;
}

function SectionHead({ title }: SectionHeadProps) {
  return (
    <h2 className="text-[12px] font-medium mb-3 px-1" style={{ color: C.textSec }}>{title}</h2>
  );
}

interface RowProps {
  icon: LucideIcon;
  label: string;
  hint?: string;
  badge?: React.ReactNode;
  onClick?: () => void;
  to?: string;
  danger?: boolean;
}

function Row({ icon: Icon, label, hint, badge, onClick, to, danger }: RowProps) {
  const inner = (
    <div className={`flex items-center gap-3.5 px-4 h-[58px] group transition-colors
      ${danger ? 'hover:bg-red-500/[0.05]' : 'hover:bg-white/[0.02]'}`}>
      <div className="w-8 h-8 rounded-lg flex items-center justify-center flex-shrink-0"
           style={{ background: danger ? 'rgba(239,68,68,0.08)' : 'rgba(255,255,255,0.05)' }}>
        <Icon size={14} style={{ color: danger ? C.bad : C.text }} />
      </div>
      <div className="flex-1 min-w-0">
        <p className="text-[13px] font-medium truncate" style={{ color: danger ? C.bad : C.text }}>{label}</p>
        {hint && <p className="text-[11.5px] truncate" style={{ color: C.textTer }}>{hint}</p>}
      </div>
      {badge}
      {(onClick || to) && <ChevronRight size={14} style={{ color: C.textTer }} className="opacity-60 group-hover:opacity-100 transition-opacity" />}
    </div>
  );
  if (to) return <Link to={to} className="block">{inner}</Link>;
  return <button type="button" data-radius="keep" onClick={onClick} className="w-full text-left">{inner}</button>;
}

interface ToggleProps {
  checked: boolean | null;
  label: string;
  onChange: (v: boolean) => void;
  disabled?: boolean;
  busy?: boolean;
  status?: string;
}

function Toggle({ checked, label, onChange, disabled, busy, status }: ToggleProps) {
  const { t } = usePortalT();
  return (
    <div className="flex shrink-0 flex-col items-end gap-1 sm:flex-row sm:items-center sm:gap-3">
      <span aria-live="polite" className="text-[12px] text-q2-mist">
        {busy ? t('as.saving') : status ?? (checked ? t('as.on') : t('as.off'))}
      </span>
      <button
        type="button"
        role="switch"
        aria-label={label}
        aria-checked={checked === true}
        aria-busy={busy || undefined}
        disabled={disabled || busy || checked === null}
        onClick={() => onChange(!checked)}
        className="flex h-11 w-12 shrink-0 items-center justify-center rounded-full focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-q2-lift focus-visible:ring-offset-2 focus-visible:ring-offset-q2-carbon disabled:cursor-not-allowed disabled:opacity-50"
      >
        <span aria-hidden="true" className={`relative h-6 w-11 rounded-full border ${checked ? 'border-q2-mist bg-q2-mist' : 'border-q2-fog bg-q2-obsidian'}`}>
          <span className={`absolute left-0.5 top-0.5 h-[18px] w-[18px] rounded-full ${checked ? 'translate-x-5 bg-q2-carbon' : 'bg-q2-fog'}`} />
        </span>
      </button>
    </div>
  );
}

// ── Types ────────────────────────────────────────────────────────────────────

type PlanType = 'solo' | 'starter' | 'pro' | 'enterprise';

const PLAN_LABELS: Record<PlanType, string> = {
  solo:       'Solo',
  starter:    'Starter',
  pro:        'Pro',
  enterprise: 'Enterprise',
};

/**
 * Les métiers proposés. La liste vit ici parce que c'est ici qu'on la choisit
 * désormais; elle était sur Réceptionniste, avec les mêmes valeurs.
 */
const BUSINESS_TYPES: { value: string; label: PortalKey }[] = [
  { value: '',              label: 'as.select' },
  { value: 'dental',        label: 'rc.biz.dental' },
  { value: 'medical',       label: 'rc.biz.medical' },
  { value: 'law',           label: 'rc.biz.law' },
  { value: 'salon',         label: 'rc.biz.salon' },
  { value: 'restaurant',    label: 'rc.biz.restaurant' },
  { value: 'garage',        label: 'rc.biz.garage' },
  { value: 'hotel',         label: 'rc.biz.hotel' },
  { value: 'home_services', label: 'rc.biz.home_services' },
  { value: 'other',         label: 'rc.biz.other' },
];

const selectCls =
  'w-full px-3.5 py-2.5 text-[13px] rounded-xl border bg-q2-carbon text-[#F5F5F7] focus:outline-none focus:border-q2-smoke-d transition-colors appearance-none';

/**
 * Base de connaissance — ce que l'agent sait de l'entreprise.
 *
 * Les trois natures et les plafonds sont ceux du backend
 * (`business-knowledge.service.ts`), recopiés ici pour que le formulaire
 * refuse avant l'aller-retour réseau. Toute divergence se voit: le serveur
 * revalide et renvoie son propre message, qu'on affiche tel quel.
 */
type KnowledgeKind = 'faq' | 'staff' | 'rule';

interface KnowledgeEntry {
  id: string;
  kind: KnowledgeKind;
  title: string;
  content: string;
  keywords: string[];
  priority: number;
  isActive: boolean;
}

const KIND_META: Record<KnowledgeKind, { label: PortalKey; hint: PortalKey; placeholder: PortalKey }> = {
  faq:   { label: 'as.kind.faq',   hint: 'as.kind.faq.hint',   placeholder: 'as.kind.faq.ph' },
  staff: { label: 'as.kind.staff', hint: 'as.kind.staff.hint', placeholder: 'as.kind.staff.ph' },
  rule:  { label: 'as.kind.rule',  hint: 'as.kind.rule.hint',  placeholder: 'as.kind.rule.ph' },
};

const KNOWLEDGE_MAX_ENTRIES = 500;
const KNOWLEDGE_MAX_TITLE = 300;
const KNOWLEDGE_MAX_CONTENT = 4000;

/** Bornes du backend (`data-retention.service.ts`). */
const RETENTION_MIN = 30;
const RETENTION_MAX = 1825;

/**
 * Les durées proposées. Le champ libre reste accessible: ces valeurs ne sont
 * qu'un raccourci vers les durées que les clients demandent réellement.
 */
const RETENTION_PRESETS: { days: number; label: PortalKey }[] = [
  { days: 30,   label: 'as.ret.30' },
  { days: 90,   label: 'as.ret.90' },
  { days: 365,  label: 'as.ret.365' },
  { days: 1825, label: 'as.ret.1825' },
];

const emptyDraft = (): { id: string | null; kind: KnowledgeKind; title: string; content: string; keywords: string } =>
  ({ id: null, kind: 'faq', title: '', content: '', keywords: '' });

// ── Main page ────────────────────────────────────────────────────────────────

export default function ClientAccount() {
  const { user, checkAuth, logout } = useAuthStore();
  const { toasts, add: addToast, remove: removeToast } = useToast();
  const { t, lang } = usePortalT();
  const setUiLang = useLang((st) => st.setLang);
  const changeUiLang = (next: PortalLang) => {
    setUiLang(next);
    api.put('/my-dashboard/profile', { language: next }).catch(() => addToast(t('acc.uiLangSaveError'), 'error'));
  };

  const [name, setName] = useState(user?.name ?? '');
  const [profileSaving, setProfileSaving] = useState(false);
  /* Changement d'adresse de connexion. L'ancien champ « Email » était
     `disabled`: le compte n'offrait aucun moyen de changer d'adresse, et un
     client qui quitte son fournisseur de messagerie perdait l'accès à son
     propre tableau de bord. */
  const [newEmail, setNewEmail] = useState('');
  const [emailPw, setEmailPw] = useState('');
  const [emailSaving, setEmailSaving] = useState(false);
  const [emailSent, setEmailSent] = useState<string | null>(null);
  const [emailError, setEmailError] = useState('');
  /* Suppression du compte (RGPD art. 17). */
  const [showDelete, setShowDelete] = useState(false);
  const [deleteConfirm, setDeleteConfirm] = useState('');
  const [deletePw, setDeletePw] = useState('');
  const [deleting, setDeleting] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [profileSaved, setProfileSaved] = useState(false);

  const [currentPw, setCurrentPw] = useState('');
  const [newPw, setNewPw] = useState('');
  const [confirmPw, setConfirmPw] = useState('');
  const [showPw, setShowPw] = useState(false);
  const [pwSaving, setPwSaving] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const [pwSaved, setPwSaved] = useState(false);
  const [pwError, setPwError] = useState('');

  const [notifEmail, setNotifEmail] = useState(true);
  const [notifWeekly, setNotifWeekly] = useState(true);
  const [notifLeads, setNotifLeads] = useState(true);
  const [notifQuota, setNotifQuota] = useState(true);
  const [notifSms, setNotifSms] = useState(true);
  const [notifSaving, setNotifSaving] = useState(false);
  const [notifError, setNotifError] = useState('');
  const notifInFlight = useRef(false);

  /**
   * L'entreprise et ses coordonnées.
   *
   * Elles vivaient sur Réceptionniste, entre la voix de l'agent et ses scripts,
   * alors qu'elles ne décrivent pas l'agent: elles décrivent le client. Elles
   * sont ici, et ELLES NE SONT PLUS ENVOYÉES PAR RÉCEPTIONNISTE — les deux vont
   * ensemble. Cette page et l'autre écrivent sur la même route, dont le PUT est
   * partiel: si Réceptionniste continuait à poster sa copie de `businessName`,
   * son autosave réécrirait par-dessus ce qui vient d'être tapé ici, avec une
   * valeur figée au chargement de sa page. Rien ne s'afficherait de travers, la
   * donnée disparaîtrait simplement.
   */
  const [agentLanguage, setAgentLanguage] = useState('fr');
  const [callerLangCfg, setCallerLangCfg] = useState<{ languages: unknown; auto: unknown }>({ languages: null, auto: false });
  /* Par où partent les messages de la réceptionniste.
     `whatsappAvailable` vient du SERVEUR et n'est pas décoratif: WhatsApp exige
     un modèle approuvé par Meta pour chaque type de message, et sans expéditeur
     ni modèle configurés, cocher la case n'enverrait jamais rien. Proposer un
     canal muet est pire que ne pas le proposer. */
  const [notificationChannel, setNotificationChannel] = useState<'sms' | 'whatsapp'>('sms');
  /* QUAND on vous prévient. Le canal ci-dessus dit OÙ. `urgent` par défaut:
     jusqu'ici personne n'était prévenu, et basculer tout le monde sur « tous »
     enverrait trente messages par jour au commerce qui reçoit trente appels. */
  const [leadAlert, setLeadAlert] = useState<'all' | 'urgent' | 'none'>('urgent');
  const [whatsappAvailable, setWhatsappAvailable] = useState(false);
  // Unknown until settings arrive: never present a local default as persisted.
  const [recordCalls, setRecordCalls] = useState<boolean | null>(null);
  const [recordSaving, setRecordSaving] = useState(false);
  const [recordError, setRecordError] = useState('');
  const recordInFlight = useRef(false);
  const [settingsError, setSettingsError] = useState('');
  const [businessName, setBusinessName] = useState('');
  const [businessType, setBusinessType] = useState('');
  const [contactPhone, setContactPhone] = useState('');
  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [postalCode, setPostalCode] = useState('');
  /* Le numéro de TVA vit ici, avec le nom et le métier (demande utilisateur):
     c'est une donnée d'IDENTITÉ de l'entreprise, pas un état d'abonnement. Il
     était sur la page Facturation, où on ne va que pour lire une facture, et
     où personne ne pense à aller renseigner l'identité de sa société.
     Le champ a QUITTÉ Facturation en même temps qu'il arrive ici: laisser les
     deux aurait donné deux sources pour une valeur, dont la dernière
     enregistrée gagne. */
  const [vatNumber, setVatNumber] = useState('');
  const [invoiceEmail, setInvoiceEmail] = useState('');
  /* Le chargement a-t-il réussi, question distincte de « le champ est-il
     vide ». Sans elle, un échec de `GET /settings` laisse le champ vide et le
     bouton actif: un clic effacerait alors un numéro qu'on n'a jamais lu. */
  const [settingsLoaded, setSettingsLoaded] = useState(false);
  /* Non modifiables ici: ils viennent du contrat, pas des préférences. */
  const [readOnly, setReadOnly] = useState<{ contactName?: string; contactEmail?: string; country?: string }>({});
  const [bizSaving, setBizSaving] = useState(false);
  const [bizSaved, setBizSaved] = useState(false);
  const [bizError, setBizError] = useState('');

  // ── Base de connaissance ──────────────────────────────────────────────────
  const [knowledge, setKnowledge] = useState<KnowledgeEntry[] | null>(null);
  const [kbError, setKbError] = useState('');
  const [kbBusy, setKbBusy] = useState(false);
  const [draft, setDraft] = useState(emptyDraft());
  const [draftOpen, setDraftOpen] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState<string | null>(null);

  // ── Rétention ─────────────────────────────────────────────────────────────
  const [retentionDays, setRetentionDays] = useState<number | null>(null);
  const [retentionIsDefault, setRetentionIsDefault] = useState(true);
  const [retentionDefault, setRetentionDefault] = useState(90);
  const [retentionSaving, setRetentionSaving] = useState(false);
  const [retentionSaved, setRetentionSaved] = useState(false);
  const [retentionError, setRetentionError] = useState('');

  /**
   * Les deux blocs ne se chargent qu'à l'ouverture de leur tiroir.
   *
   * La page Paramètres s'ouvre des dizaines de fois par jour pour changer un
   * mot de passe; aller chercher 500 entrées de base de connaissance à chaque
   * fois serait payer le prix fort pour un écran qu'on n'a pas déplié.
   */
  const loadKnowledge = useCallback(async () => {
    if (knowledge !== null) return;
    try {
      const { data } = await api.get('/my-dashboard/knowledge');
      setKnowledge(Array.isArray(data?.entries) ? data.entries : []);
    } catch {
      setKbError(t('as.kbLoadFailed'));
      setKnowledge([]);
    }
  }, [knowledge]);

  const loadRetention = useCallback(async () => {
    try {
      const { data } = await api.get('/my-dashboard/retention');
      if (typeof data?.retentionDays === 'number') setRetentionDays(data.retentionDays);
      if (typeof data?.defaultDays === 'number') setRetentionDefault(data.defaultDays);
      setRetentionIsDefault(data?.isDefault !== false);
    } catch {
      setRetentionError(t('as.retLoadFailed'));
    }
  }, []);

  /** Le serveur revalide tout: son message prime sur le nôtre. */
  const kbMessage = (e: any, fallback: string) =>
    e?.response?.data?.error ? String(e.response.data.error) : fallback;

  const submitDraft = async () => {
    const title = draft.title.trim();
    const content = draft.content.trim();
    if (!title || !content) {
      setKbError(t('as.kbRequired'));
      return;
    }
    setKbBusy(true);
    setKbError('');
    const payload = {
      kind: draft.kind,
      title,
      content,
      keywords: draft.keywords.split(',').map(k => k.trim()).filter(Boolean),
    };
    try {
      if (draft.id) {
        const { data } = await api.put(`/my-dashboard/knowledge/${draft.id}`, payload);
        setKnowledge(list => (list ?? []).map(e => (e.id === draft.id ? { ...e, ...data } : e)));
      } else {
        const { data } = await api.post('/my-dashboard/knowledge', payload);
        setKnowledge(list => [...(list ?? []), data]);
      }
      setDraft(emptyDraft());
      setDraftOpen(false);
      addToast(draft.id ? t('as.entryUpdated') : t('as.entryAdded'), 'success');
    } catch (e: any) {
      setKbError(kbMessage(e, t('as.saveFailedSoon')));
    } finally {
      setKbBusy(false);
    }
  };

  const removeEntry = async (id: string) => {
    setKbBusy(true);
    setKbError('');
    try {
      await api.delete(`/my-dashboard/knowledge/${id}`);
      setKnowledge(list => (list ?? []).filter(e => e.id !== id));
      setConfirmDelete(null);
      addToast(t('as.entryDeleted'), 'success');
    } catch (e: any) {
      setKbError(kbMessage(e, t('as.deleteFailed')));
    } finally {
      setKbBusy(false);
    }
  };

  /**
   * Amorce la base avec la FAQ du métier. Le serveur est idempotent par titre:
   * réimporter n'ajoute que ce qui manque et ne réécrit jamais une réponse que
   * le client a retouchée. On peut donc laisser le bouton toujours cliquable.
   */
  const importPreset = async () => {
    setKbBusy(true);
    setKbError('');
    try {
      const { data } = await api.post('/my-dashboard/knowledge/import-preset');
      const imported = Number(data?.imported ?? 0);
      if (imported > 0) {
        const { data: fresh } = await api.get('/my-dashboard/knowledge');
        setKnowledge(Array.isArray(fresh?.entries) ? fresh.entries : []);
        addToast(imported > 1 ? t('as.importedN', { n: imported }) : t('as.imported1'), 'success');
      } else {
        addToast(t('as.nothingToImport'), 'info');
      }
    } catch (e: any) {
      setKbError(kbMessage(e, t('as.importFailed')));
    } finally {
      setKbBusy(false);
    }
  };

  const saveRetention = async (days: number | null) => {
    setRetentionSaving(true);
    setRetentionError('');
    try {
      await api.put('/my-dashboard/retention', { retentionDays: days });
      setRetentionIsDefault(days === null);
      if (days === null) setRetentionDays(retentionDefault);
      setRetentionSaved(true);
      setTimeout(() => setRetentionSaved(false), 2000);
    } catch (e: any) {
      setRetentionError(kbMessage(e, t('as.saveFailed')));
    } finally {
      setRetentionSaving(false);
    }
  };

  const saveRecordCalls = async (value: boolean) => {
    if (recordInFlight.current || recordCalls === null || !settingsLoaded) return;
    const previous = recordCalls;
    recordInFlight.current = true;
    setRecordCalls(value);
    setRecordSaving(true);
    setRecordError('');
    let writeAccepted = false;
    try {
      await api.put('/my-dashboard/settings', { recordCalls: value });
      writeAccepted = true;
      invalidateLive('/my-dashboard/');
      // PUT only returns success. Read the effective server setting, not our intent.
      const { data } = await api.get<{ recordCalls?: boolean }>('/my-dashboard/settings');
      if (typeof data.recordCalls !== 'boolean') throw new Error('missing recording setting');
      setRecordCalls(data.recordCalls);
    } catch (e: unknown) {
      const response = e && typeof e === 'object' && 'response' in e ? e.response : null;
      const rejected = !writeAccepted && response && typeof response === 'object'
        && 'status' in response && typeof response.status === 'number'
        && response.status >= 400 && response.status < 500;
      // A timeout or failed read-back may follow a committed write: state is unknown.
      setRecordCalls(rejected ? previous : null);
      setRecordError(kbMessage(e, rejected
        ? t('as.recordNotConfirmedRetry')
        : t('as.recordNotConfirmedReload')));
    } finally {
      recordInFlight.current = false;
      setRecordSaving(false);
    }
  };

  useEffect(() => {
    // Same settings the Réceptionniste tab reads, warmed at launch: from the
    // cache it is already there, so the toggles never render at their defaults
    // and then jump.
    fetchLive<any>('/my-dashboard/settings').then((data) => {
      const notif = data?.vapiConfig?.notifications as {
        notifEmail?: boolean;
        notifWeekly?: boolean;
        notifLeads?: boolean;
        notifQuota?: boolean;
        notifSms?: boolean;
      } | undefined;
      if (notif) {
        if (typeof notif.notifEmail  === 'boolean') setNotifEmail(notif.notifEmail);
        if (typeof notif.notifWeekly === 'boolean') setNotifWeekly(notif.notifWeekly);
        if (typeof notif.notifLeads  === 'boolean') setNotifLeads(notif.notifLeads);
        if (typeof notif.notifQuota  === 'boolean') setNotifQuota(notif.notifQuota);
        if (typeof notif.notifSms    === 'boolean') setNotifSms(notif.notifSms);
      }
      if (['all', 'urgent', 'none'].includes(data?.leadAlert)) setLeadAlert(data.leadAlert);
      if (data?.notificationChannel === 'whatsapp' || data?.notificationChannel === 'sms') {
        setNotificationChannel(data.notificationChannel);
      }
      if (typeof data?.recordCalls === 'boolean') setRecordCalls(data.recordCalls);
      else setRecordError(t('as.recordLoadFailed'));
      setWhatsappAvailable(!!data?.whatsappAvailable);
      if (data?.agentLanguage) setAgentLanguage(data.agentLanguage);
      setCallerLangCfg({ languages: data?.vapiConfig?.callerLanguages ?? null, auto: data?.vapiConfig?.autoLanguage ?? false });
      setBusinessName(data?.businessName || '');
      setBusinessType(data?.businessType || '');
      setContactPhone(data?.contactPhone || '');
      setAddress(data?.address || '');
      setCity(data?.city || '');
      setPostalCode(data?.postalCode || '');
      setVatNumber(data?.vatNumber || '');
      setInvoiceEmail(data?.invoiceEmail || '');
      setSettingsLoaded(true);
      setReadOnly({ contactName: data?.contactName, contactEmail: data?.contactEmail, country: data?.country });
    }).catch(() => {
      setSettingsError(t('as.settingsLoadFailed'));
    });
  }, []);

  /**
   * Enregistrement explicite, au bouton, et non en autosave.
   *
   * Réceptionniste sauvegarde toute seule 900 ms après la dernière frappe. Ici
   * on écrit le nom de l'entreprise et la langue de l'agent: deux valeurs qui
   * partent droit dans le prompt de l'assistant et déclenchent une resync Vapi
   * côté serveur. Les enregistrer à chaque lettre tapée ferait resynchroniser
   * l'assistant une fois par caractère.
   */
  const saveBusiness = async () => {
    setBizSaving(true);
    setBizError('');
    try {
      // Charge utile partielle: uniquement les champs de cette page. Le PUT
      // côté serveur ne touche que ce qu'il reçoit, donc les scripts, horaires
      // et voix réglés sur Réceptionniste ne sont pas concernés.
      await api.put('/my-dashboard/settings', {
        agentLanguage, businessName, businessType,
        contactPhone, address, city, postalCode,
        /* Le numéro de TVA n'est envoyé QUE si les réglages ont bien été lus.
           Le PUT est partiel côté serveur (`if (body.x !== undefined)`), donc
           l'omettre le laisse intact; l'envoyer vide après un chargement raté
           l'effacerait. */
        ...(settingsLoaded ? { vatNumber, invoiceEmail } : {}),
      });
      invalidateLive('/my-dashboard/');
      setBizSaved(true);
      setTimeout(() => setBizSaved(false), 2000);
    } catch (e: any) {
      const code = e?.response?.data?.code;
      setBizError(t(code === 'vat_be_checksum' ? 'as.err.vatBe' : code === 'vat_invalid' ? 'as.err.vat' : code === 'invoice_email_invalid' ? 'as.err.invoiceEmail' : 'as.saveFailedSoon'));
    } finally {
      setBizSaving(false);
    }
  };

  const saveNotifications = async (vals: {
    notifEmail: boolean; notifWeekly: boolean; notifLeads: boolean; notifQuota: boolean; notifSms: boolean;
  }) => {
    if (notifInFlight.current || !settingsLoaded) return;
    const previous = { notifEmail, notifWeekly, notifLeads, notifQuota, notifSms };
    const apply = (values: typeof previous) => {
      setNotifEmail(values.notifEmail);
      setNotifWeekly(values.notifWeekly);
      setNotifLeads(values.notifLeads);
      setNotifQuota(values.notifQuota);
      setNotifSms(values.notifSms);
    };
    notifInFlight.current = true;
    setNotifSaving(true);
    setNotifError('');
    apply(vals);
    try {
      await api.put('/my-dashboard/notifications', vals);
      invalidateLive('/my-dashboard/');
      const { data } = await api.get<{ vapiConfig?: { notifications?: typeof previous } }>('/my-dashboard/settings');
      const saved = data.vapiConfig?.notifications;
      if (!saved || Object.keys(previous).some(key => typeof saved[key as keyof typeof previous] !== 'boolean')) {
        throw new Error('missing notification settings');
      }
      apply(saved);
    } catch (e: unknown) {
      apply(previous);
      setNotifError(kbMessage(e, t('as.notifSaveFailed')));
    } finally {
      notifInFlight.current = false;
      setNotifSaving(false);
    }
  };

  const [open, setOpen] = useState<string | null>(null);
  const toggle = (k: string) => setOpen(o => (o === k ? null : k));

  const handleUpdateProfile = async () => {
    setProfileSaving(true);
    try {
      await api.put('/my-dashboard/profile', { name });
      setProfileSaved(true);
      checkAuth();
      setTimeout(() => setProfileSaved(false), 2000);
    } catch (e: any) {
      addToast(e?.response?.data?.error || t('as.nameSaveFailed'), 'error');
    }
    finally { setProfileSaving(false); }
  };

  /* La bascule d'adresse ne se fait PAS ici: la route enregistre la demande et
     envoie un lien à la NOUVELLE adresse. Tant qu'il n'est pas cliqué, la
     connexion continue avec l'ancienne, et une faute de frappe reste sans
     conséquence. La page dit donc « vérifiez votre boîte », jamais « c'est
     changé ». */
  const handleChangeEmail = async () => {
    setEmailError('');
    setEmailSent(null);
    setEmailSaving(true);
    try {
      const { data } = await api.put('/my-dashboard/email', { newEmail: newEmail.trim(), currentPassword: emailPw });
      setEmailSent(data?.pendingEmail || newEmail.trim());
      setNewEmail('');
      setEmailPw('');
    } catch (e: any) {
      setEmailError(e?.response?.data?.error || t('as.requestFailed'));
    } finally {
      setEmailSaving(false);
    }
  };

  /* La suppression est définitive et emporte l'abonnement: le nom exact de
     l'entreprise est exigé, tapé à la main. Un « oui » se clique sans lire.
     Au retour, on déconnecte: la session pointe sur un compte qui n'existe
     plus, et toute requête suivante répondrait 401 sans rien expliquer. */
  const handleDeleteAccount = async () => {
    setDeleteError('');
    setDeleting(true);
    try {
      await api.delete('/my-dashboard/account', { data: { password: deletePw, confirm: deleteConfirm } });
      logout();
    } catch (e: any) {
      setDeleteError(e?.response?.data?.error || t('as.accountDeleteFailed'));
    } finally {
      setDeleting(false);
    }
  };

  /* Le fichier est reçu en mémoire puis rendu téléchargeable, plutôt que
     d'ouvrir la route dans un onglet: elle est authentifiée par un en-tête que
     seule la couche `api` porte, et une navigation ordinaire repartirait avec
     un 401. L'URL temporaire est libérée derrière, sinon le fichier reste en
     mémoire tant que l'onglet vit. */
  const handleExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const res = await api.get('/my-dashboard/export', { responseType: 'blob' });
      const url = URL.createObjectURL(new Blob([res.data], { type: 'application/json' }));
      const a = document.createElement('a');
      a.href = url;
      a.download = `qwillio-export-${new Date().toISOString().slice(0, 10)}.json`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch {
      const msg = t('acc.exportError');
      setExportError(msg);
      addToast(msg, 'error');
    } finally {
      setExporting(false);
    }
  };

  const handleChangePassword = async () => {
    setPwError('');
    if (newPw !== confirmPw) { setPwError(t('acc.pw.mismatch')); return; }
    if (newPw.length < NEW_PASSWORD_MIN) { setPwError(t('acc.pw.tooShort', { n: NEW_PASSWORD_MIN })); return; }
    setPwSaving(true);
    try {
      await api.put('/my-dashboard/password', { currentPassword: currentPw, newPassword: newPw });
      setPwSaved(true);
      setCurrentPw(''); setNewPw(''); setConfirmPw('');
      setTimeout(() => setPwSaved(false), 2000);
    } catch (err: unknown) {
      const errMsg = (err as { response?: { data?: { error?: string } } })?.response?.data?.error;
      setPwError(errMsg ?? t('acc.pw.error'));
    } finally { setPwSaving(false); }
  };

  const initials = (user?.name ?? 'U').split(' ').map((n: string) => n[0]).join('').toUpperCase().slice(0, 2);
  /* Tout ce qui n'était ni `starter` ni `enterprise` retombait sur « PRO »,
     y compris SOLO, le forfait d'entrée: le client d'entrée de gamme lisait
     donc le nom d'un forfait plus cher que le sien sur sa page de compte.
     Le libellé vient du forfait quand on le connaît, et de rien sinon. */
  const rawPlan = (user as unknown as Record<string, unknown> | undefined)?.planType;
  const planType: PlanType | null =
    typeof rawPlan === 'string' && rawPlan in PLAN_LABELS ? (rawPlan as PlanType) : null;
  const planLabel = planType ? PLAN_LABELS[planType] : t('acc.planUnknown');

  return (
    <div className="max-w-[720px] space-y-6">
      <ToastContainer toasts={toasts} remove={removeToast} />

      {/* ─── Header ─── */}
      <motion.div initial={{ opacity: 0, y: -6 }} animate={{ opacity: 1, y: 0 }}>
        <h1 className="text-[22px] font-semibold tracking-tight" style={{ color: C.text }}>{t('acc.title')}</h1>
        <p className="text-[12.5px] mt-0.5" style={{ color: C.textSec }}>{t('acc.subtitle')}</p>
      </motion.div>

      {/* ─── Identity ─── */}
      <Card>
        <div className="p-5 flex items-center gap-4">
          <div className="w-[60px] h-[60px] rounded-full flex items-center justify-center flex-shrink-0"
               style={{ background: 'linear-gradient(135deg, #252529 0%, #141417 100%)', border: `1px solid ${C.border}` }}>
            <span className="text-[20px] font-semibold" style={{ color: C.text }}>{initials}</span>
          </div>
          <div className="flex-1 min-w-0">
            <p className="text-[16px] font-semibold truncate" style={{ color: C.text }}>{user?.name ?? t('acc.userFallback')}</p>
            <p className="text-[12.5px] truncate" style={{ color: C.textSec }}>{user?.email}</p>
          </div>
          <span className="text-[11px] font-medium px-2.5 py-1 rounded-full"
                style={{ background: 'rgba(255,255,255,0.06)', color: C.text }}>
            {planLabel}
          </span>
        </div>
      </Card>

      {/* ─── Compte ─── */}
      <section>
        <SectionHead title={t('acc.section.account')} />
        <Card>
          <Row icon={User} label={t('acc.profile')} hint={t('acc.profileHint')}
               onClick={() => toggle('profile')} />
          <AnimatePresence initial={false}>
            {open === 'profile' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }} className="overflow-hidden" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="p-5 space-y-3">
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.fullName')}</label>
                    <input type="text" value={name} onChange={e => setName(e.target.value)}
                      className={inputCls + ' mt-1.5'}
                      style={{ borderColor: C.border }}
                      onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                      onBlur={e => e.currentTarget.style.borderColor = C.border} />
                  </div>
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.loginEmail')}</label>
                    <input type="email" value={user?.email ?? ''} disabled
                      className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                  </div>
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleUpdateProfile}
                      disabled={profileSaving}
                      className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors"
                      style={{ background: C.text, color: '#0B0B0D' }}
                    >
                      {profileSaving ? t('acc.saving') : t('acc.save')}
                    </button>
                    {profileSaved && <span className="text-[12px] flex items-center gap-1" style={{ color: C.ok }}><Check size={13} /> {t('acc.saved')}</span>}
                  </div>

                  {/* CHANGER D'ADRESSE. En deux temps, volontairement: la
                      nouvelle adresse reçoit un lien, et c'est lui qui fait
                      basculer le compte. Le mot de passe est redemandé, parce
                      qu'une session laissée ouverte sur un poste partagé ne
                      doit pas suffire à détourner un compte. */}
                  <div className="pt-4 space-y-3" style={{ borderTop: `1px solid ${C.border}` }}>
                    <div>
                      <p className="text-[12.5px]" style={{ color: C.text }}>{t('acc.changeEmail')}</p>
                      <p className="text-[12px] mt-0.5" style={{ color: C.textTer }}>
                        {t('acc.changeEmailHint')}
                      </p>
                    </div>
                    <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                      <div>
                        <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.newEmail')}</label>
                        <input type="email" value={newEmail} onChange={e => setNewEmail(e.target.value)}
                          autoComplete="email" placeholder={t('acc.emailPlaceholder')}
                          className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                      </div>
                      <div>
                        <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.currentPw')}</label>
                        <input type="password" value={emailPw} onChange={e => setEmailPw(e.target.value)}
                          autoComplete="current-password"
                          className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                      </div>
                    </div>
                    {emailError && <p className="text-[12px]" style={{ color: C.bad }}>{emailError}</p>}
                    {emailSent && (
                      <p className="text-[12px] flex items-start gap-1.5" style={{ color: C.ok }}>
                        <Check size={13} className="mt-0.5 flex-shrink-0" />
                        <span>{t('acc.linkSent', { email: emailSent })}</span>
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={handleChangeEmail}
                      disabled={emailSaving || !newEmail.trim() || !emailPw}
                      className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors"
                      style={{ border: `1px solid ${C.border}`, color: C.text }}
                    >
                      {emailSaving ? t('acc.sending') : t('acc.sendLink')}
                    </button>
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={Lock} label={t('acc.security')} hint={t('acc.securityHint')}
               onClick={() => toggle('security')} />
          <AnimatePresence initial={false}>
            {open === 'security' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }} className="overflow-hidden" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="p-5 space-y-3">
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.currentPw')}</label>
                    <div className="relative mt-1.5">
                      <input type={showPw ? 'text' : 'password'} value={currentPw} onChange={e => setCurrentPw(e.target.value)}
                        className={inputCls + ' pr-10'} style={{ borderColor: C.border }} />
                      <button
                        type="button"
                        aria-label={showPw ? t('acc.hidePw') : t('acc.showPw')}
                        onClick={() => setShowPw(s => !s)}
                        className="absolute right-3 top-1/2 -translate-y-1/2"
                        style={{ color: C.textSec }}
                      >
                        {showPw ? <EyeOff size={15} /> : <Eye size={15} />}
                      </button>
                    </div>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.newPw')}</label>
                      <input type={showPw ? 'text' : 'password'} value={newPw} onChange={e => setNewPw(e.target.value)}
                        className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.confirmPw')}</label>
                      <input type={showPw ? 'text' : 'password'} value={confirmPw} onChange={e => setConfirmPw(e.target.value)}
                        className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                    </div>
                  </div>
                  <p className="text-[11px]" style={{ color: C.textTer }}>{t('acc.pwRule', { n: NEW_PASSWORD_MIN })}</p>
                  {pwError && <p className="text-[12px]" style={{ color: C.bad }}>{pwError}</p>}
                  <div className="flex items-center gap-3 pt-2">
                    <button
                      type="button"
                      onClick={handleChangePassword}
                      disabled={pwSaving || !currentPw || !newPw}
                      className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors"
                      style={{ background: C.text, color: '#0B0B0D' }}
                    >
                      {pwSaving ? t('acc.changing') : t('acc.changePw')}
                    </button>
                    {pwSaved && <span className="text-[12px] flex items-center gap-1" style={{ color: C.ok }}><Check size={13} /> {t('acc.changed')}</span>}
                  </div>

                  {/* EXPORT DE SES DONNÉES (RGPD art. 20). La page RGPD du site
                      promet ce droit depuis toujours, et il n'existait aucun
                      moyen de l'exercer autrement qu'en nous écrivant. Le
                      fichier part en JSON, lisible par une machine comme le
                      texte l'exige.
                      Le téléchargement passe par un objet blob et non par un
                      lien direct: la route est authentifiée par un en-tête, et
                      une navigation ordinaire ne le porterait pas. */}
                  <div className="pt-4" style={{ borderTop: `1px solid ${C.border}` }}>
                    <p className="text-[12.5px] mb-1" style={{ color: C.text }}>{t('acc.yourData')}</p>
                    <p className="text-[12px] mb-3" style={{ color: C.textTer }}>
                      {t('acc.yourDataHint')}
                    </p>
                    <button
                      type="button"
                      onClick={handleExport}
                      disabled={exporting}
                      className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors"
                      style={{ border: `1px solid ${C.border}`, color: C.text }}
                    >
                      {exporting ? t('acc.preparing') : t('acc.download')}
                    </button>
                    {exportError && <p className="text-[12px] mt-2" style={{ color: C.bad }}>{exportError}</p>}
                  </div>

                  {/* SUPPRESSION DU COMPTE (RGPD art. 17). Le pendant de
                      l'export, et pour la même raison: la page « Vos données »
                      promet le droit à l'effacement, et il n'existait aucun
                      moyen de l'exercer autrement qu'en nous écrivant.
                      Elle est repliée par défaut: une action définitive ne
                      s'offre pas au clic distrait, elle se demande. */}
                  <div className="pt-4" style={{ borderTop: `1px solid ${C.border}` }}>
                    <p className="text-[12.5px] mb-1" style={{ color: C.text }}>{t('acc.delete')}</p>
                    <p className="text-[12px] mb-3" style={{ color: C.textTer }}>
                      {t('acc.deleteHint')}
                    </p>
                    {!showDelete ? (
                      <button
                        type="button"
                        onClick={() => setShowDelete(true)}
                        className="px-4 h-9 text-[12.5px] font-medium rounded-full transition-colors"
                        style={{ border: `1px solid ${C.bad}40`, color: C.bad }}
                      >
                        {t('acc.delete')}
                      </button>
                    ) : (
                      <div className="space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <div>
                            <label className="text-[11px] font-medium" style={{ color: C.textTer }}>
                              {t('acc.businessName')}
                            </label>
                            <input type="text" value={deleteConfirm} onChange={e => setDeleteConfirm(e.target.value)}
                              placeholder={businessName || t('acc.exactName')}
                              className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                          </div>
                          <div>
                            <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('acc.password')}</label>
                            <input type="password" value={deletePw} onChange={e => setDeletePw(e.target.value)}
                              autoComplete="current-password"
                              className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                          </div>
                        </div>
                        {deleteError && <p className="text-[12px]" style={{ color: C.bad }}>{deleteError}</p>}
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => { setShowDelete(false); setDeleteConfirm(''); setDeletePw(''); setDeleteError(''); }}
                            className="px-4 h-9 text-[12.5px] font-medium rounded-full transition-colors"
                            style={{ border: `1px solid ${C.border}`, color: C.textSec }}
                          >
                            {t('acc.cancel')}
                          </button>
                          <button
                            type="button"
                            onClick={handleDeleteAccount}
                            /* Le bouton n'est actif qu'une fois le nom exact
                               tapé: la comparaison est faite aussi côté
                               serveur, celle-ci n'est là que pour éviter un
                               aller-retour inutile. */
                            disabled={deleting || !deleteConfirm.trim()}
                            className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-40 transition-colors text-white"
                            style={{ background: C.bad }}
                          >
                            {deleting ? t('acc.deleting') : t('acc.deleteForever')}
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={Bell} label={t('as.notif')} hint={t('as.notifHint')}
               onClick={() => toggle('notif')} />
          <AnimatePresence initial={false}>
            {open === 'notif' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }} className="overflow-hidden" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="p-5">
                  {/* PAR OÙ partent les messages, avant de dire lesquels.
                      Le canal se choisit une fois et vaut pour tous les envois;
                      les interrupteurs en dessous décident du contenu. Les
                      poser dans l'autre ordre ferait cocher des alertes sans
                      savoir où elles arrivent. */}
                  <div className="pb-4 mb-3" style={{ borderBottom: `1px solid ${C.border}` }}>
                    <p className="text-[13px] font-medium mb-1" style={{ color: C.text }}>{t('as.channel')}</p>
                    <p className="text-[11.5px] mb-3" style={{ color: C.textTer }}>
                      {t('as.channelHint')}
                    </p>
                    <div className="flex gap-2">
                      {([
                        { key: 'sms' as const, label: 'SMS' },
                        { key: 'whatsapp' as const, label: 'WhatsApp' },
                      ]).map(opt => {
                        const active = notificationChannel === opt.key;
                        const blocked = opt.key === 'whatsapp' && !whatsappAvailable;
                        return (
                          <button
                            key={opt.key}
                            type="button"
                            disabled={blocked}
                            onClick={() => {
                              if (blocked) return;
                              setNotificationChannel(opt.key);
                              void api.put('/my-dashboard/settings', { notificationChannel: opt.key })
                                .then(() => invalidateLive('/my-dashboard/'))
                                .catch(() => setNotificationChannel(notificationChannel));
                            }}
                            className="h-9 px-4 rounded-full text-[12.5px] font-medium transition-colors disabled:cursor-not-allowed disabled:opacity-50"
                            style={active
                              ? { background: 'rgba(122,95,255,0.16)', color: '#b9a8ff' }
                              : { background: 'rgba(255,255,255,0.04)', color: C.textSec }}
                          >
                            {opt.label}
                          </button>
                        );
                      })}
                    </div>
                    {!whatsappAvailable && (
                      <p className="text-[11px] mt-2.5" style={{ color: C.textTer }}>
                        {t('as.waOff')}
                      </p>
                    )}
                    {whatsappAvailable && notificationChannel === 'whatsapp' && (
                      <p className="text-[11px] mt-2.5" style={{ color: C.textTer }}>
                        {t('as.waFallback')}
                      </p>
                    )}

                    {/* QUAND vous prévenir, une fois su PAR OÙ. Posé après le
                        canal et non avant: choisir la fréquence d'une alerte
                        sans savoir où elle arrive ne veut rien dire. */}
                    <div className="mt-4 pt-4" style={{ borderTop: `1px solid ${C.border}` }}>
                      <p className="text-[13px] font-medium mb-1" style={{ color: C.text }}>
                        {t('as.alertTitle')}
                      </p>
                      <p className="text-[11.5px] mb-3" style={{ color: C.textTer }}>
                        {t('as.alertHint')}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        {([
                          { key: 'urgent' as const, label: t('as.alert.urgent') },
                          { key: 'all' as const,    label: t('as.alert.all') },
                          { key: 'none' as const,   label: t('as.alert.none') },
                        ]).map(opt => {
                          const active = leadAlert === opt.key;
                          return (
                            <button
                              key={opt.key}
                              type="button"
                              onClick={() => {
                                const prev = leadAlert;
                                setLeadAlert(opt.key);
                                void api.put('/my-dashboard/settings', { leadAlert: opt.key })
                                  .then(() => invalidateLive('/my-dashboard/'))
                                  .catch(() => setLeadAlert(prev));
                              }}
                              className="h-9 px-4 rounded-full text-[12.5px] font-medium transition-colors"
                              style={active
                                ? { background: 'rgba(122,95,255,0.16)', color: '#b9a8ff' }
                                : { background: 'rgba(255,255,255,0.04)', color: C.textSec }}
                            >
                              {opt.label}
                            </button>
                          );
                        })}
                      </div>
                      <p className="text-[11px] mt-2.5" style={{ color: C.textTer }}>
                        {leadAlert === 'urgent' && t('as.alert.urgent.d')}
                        {leadAlert === 'all' && t('as.alert.all.d')}
                        {leadAlert === 'none' && t('as.alert.none.d')}
                      </p>
                    </div>
                  </div>
                  <Link to="/dashboard/notifications" className="flex items-center justify-between gap-3 py-2.5 text-[12.5px] transition-colors hover:opacity-80" style={{ color: C.textSec, borderBottom: `1px solid ${C.border}` }}>
                    {t('as.n.detailed')}
                    <span aria-hidden="true">›</span>
                  </Link>
                  {([
                    { label: t('as.n.email'),  desc: t('as.n.email.d'),   checked: notifEmail,  set: (v: boolean) => { void saveNotifications({ notifEmail: v, notifWeekly, notifLeads, notifQuota, notifSms }); } },
                    { label: t('as.n.sms'),    desc: t('as.n.sms.d'), checked: notifSms,    set: (v: boolean) => { void saveNotifications({ notifEmail, notifWeekly, notifLeads, notifQuota, notifSms: v }); } },
                    { label: t('as.n.weekly'), desc: t('as.n.weekly.d'),  checked: notifWeekly, set: (v: boolean) => { void saveNotifications({ notifEmail, notifWeekly: v, notifLeads, notifQuota, notifSms }); } },
                    { label: t('as.n.leads'),  desc: t('as.n.leads.d'), checked: notifLeads,  set: (v: boolean) => { void saveNotifications({ notifEmail, notifWeekly, notifLeads: v, notifQuota, notifSms }); } },
                    { label: t('as.n.quota'),  desc: t('as.n.quota.d'),   checked: notifQuota,  set: (v: boolean) => { void saveNotifications({ notifEmail, notifWeekly, notifLeads, notifQuota: v, notifSms }); } },
                  ] as const).map((n, i, arr) => (
                    <div key={i} className="flex items-center justify-between gap-3 py-2.5"
                         style={{ borderBottom: i < arr.length - 1 ? `1px solid ${C.border}` : undefined }}>
                      <div className="min-w-0">
                        <p className="text-[13px] font-medium" style={{ color: C.text }}>{n.label}</p>
                        <p className="text-[11.5px]" style={{ color: C.textTer }}>{n.desc}</p>
                      </div>
                      <Toggle label={n.label} checked={settingsLoaded ? n.checked : null} onChange={n.set}
                        disabled={!settingsLoaded} busy={notifSaving}
                        status={!settingsLoaded ? (settingsError ? t('as.unavailable') : t('as.loading')) : undefined} />
                    </div>
                  ))}
                  {notifError && <p role="alert" className="pt-2 text-[12px]" style={{ color: C.bad }}>{notifError}</p>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </section>

      {/* ─── Rappels et avis ─── */}
      <section id="rappels-avis">
        <SectionHead title={t('sa.section')} />
        <Card>
          <SmsAutomationSection />
        </Card>
      </section>

      {/* ─── Entreprise ─── */}
      <section>
        <SectionHead title={t('as.business')} />
        <Card>
          <Row icon={Building2} label={t('as.identity')} hint={businessName || t('as.identityHint')}
               onClick={() => toggle('business')} />
          <AnimatePresence initial={false}>
            {open === 'business' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }} className="overflow-hidden" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="p-5 space-y-3">
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.bizName')}</label>
                    <input type="text" value={businessName} onChange={e => setBusinessName(e.target.value)}
                      placeholder={t('as.bizNamePh')}
                      className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                    <p className="text-[11px] mt-1" style={{ color: C.textTer }}>{t('as.bizNameHint')}</p>
                  </div>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.trade')}</label>
                      <select value={businessType} onChange={e => setBusinessType(e.target.value)}
                        className={selectCls + ' mt-1.5'} style={{ borderColor: C.border }}>
                        {BUSINESS_TYPES.map(b => <option key={b.value} value={b.value}>{t(b.label)}</option>)}
                      </select>
                      <p className="text-[11px] mt-1" style={{ color: C.textTer }}>{t('as.tradeHint')}</p>
                    </div>
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.agentLang')}</label>
                      <select value={agentLanguage} onChange={e => setAgentLanguage(e.target.value)}
                        className={selectCls + ' mt-1.5'} style={{ borderColor: C.border }}>
                        <option value="fr">{t('lang.fr')}</option>
                        <option value="en">{t('lang.en')}</option>
                        <option value="nl">{t('lang.nl')}</option>
                      </select>
                      <p className="text-[11px] mt-1" style={{ color: C.textTer }}>{t('as.agentLangHint')}</p>
                    </div>
                  </div>
                  <CallerLanguagesControl primary={agentLanguage} initialLanguages={callerLangCfg.languages} initialAuto={callerLangCfg.auto} />
                  {/* Le numéro de TVA, avec le nom et le métier: c'est
                      l'identité de la société, au même titre qu'eux. Il vivait
                      sur Facturation, où l'on ne va que pour lire une facture.
                      Sans lui, la facture Stripe sort sans mention de TVA: un
                      client belge assujetti ne peut pas la porter en compte, et
                      un client d'un autre État membre perd l'autoliquidation.
                      C'est la première chose que son comptable réclame. */}
                  <div>
                    <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.vat')}</label>
                    <input
                      type="text"
                      value={vatNumber}
                      onChange={e => setVatNumber(e.target.value)}
                      disabled={!settingsLoaded}
                      placeholder="BE0123456789"
                      /* `characters` et non `words`: un numéro de TVA commence
                         par deux lettres de pays, que la majuscule automatique
                         d'iOS ne pose que sur la première. */
                      autoCapitalize="characters"
                      autoCorrect="off"
                      spellCheck={false}
                      className={inputCls + ' mt-1.5 font-mono'}
                      style={{ borderColor: C.border }}
                    />
                    <p className="text-[11px] mt-1" style={{ color: C.textTer }}>
                      {t('as.vatHint')}
                    </p>
                  </div>
                  <div>
                    <label htmlFor="invoice-email" className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.invoiceEmail')}</label>
                    <input
                      id="invoice-email"
                      type="email"
                      value={invoiceEmail}
                      onChange={e => setInvoiceEmail(e.target.value)}
                      disabled={!settingsLoaded}
                      placeholder={readOnly?.contactEmail || 'compta@exemple.be'}
                      className={inputCls + ' mt-1.5'}
                      style={{ borderColor: C.border }}
                    />
                    <p className="text-[11px] mt-1" style={{ color: C.textTer }}>{t('as.invoiceEmailHint')}</p>
                  </div>
                  {bizError && <p className="text-[12px]" style={{ color: C.bad }}>{bizError}</p>}
                  <div className="flex items-center gap-3 pt-2">
                    <button type="button" onClick={saveBusiness} disabled={bizSaving}
                      className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors"
                      style={{ background: C.text, color: '#0B0B0D' }}>
                      {bizSaving ? t('as.saving') : t('as.save')}
                    </button>
                    {bizSaved && <span className="text-[12px] flex items-center gap-1" style={{ color: C.ok }}><Check size={13} /> {t('acc.saved')}</span>}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={MapPin} label={t('as.contact')} hint={[city, postalCode].filter(Boolean).join(' ') || t('as.contactHint')}
               onClick={() => toggle('contact')} />
          <AnimatePresence initial={false}>
            {open === 'contact' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }} className="overflow-hidden" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="p-5 space-y-3">
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.contactPhone')}</label>
                      <input type="tel" value={contactPhone} onChange={e => setContactPhone(e.target.value)}
                        placeholder="+32 470 00 00 00" className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.address')}</label>
                      <input type="text" value={address} onChange={e => setAddress(e.target.value)}
                        placeholder={t('as.addressPh')} className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.city')}</label>
                      <input type="text" value={city} onChange={e => setCity(e.target.value)}
                        placeholder={t('as.cityPh')} className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                    </div>
                    <div>
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.postal')}</label>
                      <input type="text" value={postalCode} onChange={e => setPostalCode(e.target.value)}
                        placeholder="1000" className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }} />
                    </div>
                  </div>
                  <div className="pt-1 space-y-1.5">
                    {([
                      [t('as.mainContact'), readOnly.contactName],
                      [t('as.email'), readOnly.contactEmail],
                      [t('as.country'), readOnly.country],
                    ] as const).map(([label, value]) => (
                      <div key={label} className="flex items-center justify-between text-[12.5px]">
                        <span style={{ color: C.textTer }}>{label}</span>
                        <span style={{ color: C.textSec }}>{value || t('common.notSet')}</span>
                      </div>
                    ))}
                  </div>
                  {bizError && <p className="text-[12px]" style={{ color: C.bad }}>{bizError}</p>}
                  <div className="flex items-center gap-3 pt-2">
                    <button type="button" onClick={saveBusiness} disabled={bizSaving}
                      className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors"
                      style={{ background: C.text, color: '#0B0B0D' }}>
                      {bizSaving ? t('as.saving') : t('as.save')}
                    </button>
                    {bizSaved && <span className="text-[12px] flex items-center gap-1" style={{ color: C.ok }}><Check size={13} /> {t('acc.saved')}</span>}
                  </div>
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </section>

      {/* ─── Données ─── */}
      <section>
        <SectionHead title={t('as.data')} />
        <Card>
          {/* BASE DE CONNAISSANCE. Les routes existaient depuis la PR #133 sans
              aucune porte d'entrée: le client restait devant la zone de texte
              libre de Réceptionniste. Ici il saisit des entrées nommées, que
              l'agent retrouve une par une au lieu d'avaler un bloc de 8000
              caractères. */}
          <Row
            icon={BookOpen}
            label={t('as.kb')}
            hint={
              knowledge === null
                ? t('as.kbHint')
                : knowledge.length === 0
                  ? t('as.kbEmpty')
                  : knowledge.length > 1 ? t('as.kbCountN', { n: knowledge.length }) : t('as.kbCount1')
            }
            onClick={() => { toggle('knowledge'); void loadKnowledge(); }}
          />
          <AnimatePresence initial={false}>
            {open === 'knowledge' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }} className="overflow-hidden" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="p-5 space-y-4">
                  <p className="text-[12px] leading-relaxed" style={{ color: C.textTer }}>
                    {t('as.kbIntro')}
                  </p>

                  <div className="flex flex-wrap items-center gap-2">
                    <button
                      type="button"
                      onClick={importPreset}
                      disabled={kbBusy || !businessType}
                      className="px-3.5 h-9 text-[12.5px] font-medium rounded-full inline-flex items-center gap-2 disabled:opacity-40 transition-colors active:scale-[0.97]"
                      style={{ background: C.text, color: '#0B0B0D' }}
                    >
                      <Sparkles size={13} />
                      {t('as.kbImport')}
                    </button>
                    <button
                      type="button"
                      onClick={() => { setDraft(emptyDraft()); setDraftOpen(v => !v); setKbError(''); }}
                      disabled={kbBusy || (knowledge?.length ?? 0) >= KNOWLEDGE_MAX_ENTRIES}
                      className="px-3.5 h-9 text-[12.5px] font-medium rounded-full border inline-flex items-center gap-2 disabled:opacity-40 transition-colors active:scale-[0.97]"
                      style={{ borderColor: C.border, color: C.text }}
                    >
                      <Plus size={13} />
                      {t('as.add')}
                    </button>
                  </div>

                  {!businessType && (
                    <p className="text-[12px] flex items-start gap-1.5" style={{ color: C.textTer }}>
                      <AlertTriangle size={13} className="mt-0.5 flex-shrink-0" />
                      <span>
                        {t('as.kbNeedTrade')}
                      </span>
                    </p>
                  )}

                  {kbError && <p className="text-[12px]" style={{ color: C.bad }}>{kbError}</p>}

                  {/* Formulaire d'ajout / d'édition. */}
                  <AnimatePresence initial={false}>
                    {draftOpen && (
                      <motion.div
                        initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                        transition={{ duration: 0.16, ease: [0.16, 1, 0.3, 1] }}
                        className="rounded-xl border p-4 space-y-3"
                        style={{ borderColor: C.borderHi, background: 'rgba(255,255,255,0.02)' }}
                      >
                        <div>
                          <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.kind')}</label>
                          <select
                            value={draft.kind}
                            onChange={e => setDraft(d => ({ ...d, kind: e.target.value as KnowledgeKind }))}
                            className={selectCls + ' mt-1.5'} style={{ borderColor: C.border }}
                          >
                            {(Object.keys(KIND_META) as KnowledgeKind[]).map(k => (
                              <option key={k} value={k} style={{ background: C.bg }}>{t(KIND_META[k].label)}</option>
                            ))}
                          </select>
                          <p className="text-[11.5px] mt-1.5" style={{ color: C.textTer }}>{t(KIND_META[draft.kind].hint)}</p>
                        </div>
                        <div>
                          <label className="text-[11px] font-medium" style={{ color: C.textTer }}>{t('as.entryTitle')}</label>
                          <input
                            type="text" value={draft.title} maxLength={KNOWLEDGE_MAX_TITLE}
                            placeholder={t(KIND_META[draft.kind].placeholder)}
                            onChange={e => setDraft(d => ({ ...d, title: e.target.value }))}
                            className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }}
                            onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                            onBlur={e => e.currentTarget.style.borderColor = C.border}
                          />
                        </div>
                        <div>
                          <label className="text-[11px] font-medium" style={{ color: C.textTer }}>
                            {draft.kind === 'faq' ? t('as.answer') : t('as.detail')}
                          </label>
                          <textarea
                            value={draft.content} rows={3} maxLength={KNOWLEDGE_MAX_CONTENT}
                            onChange={e => setDraft(d => ({ ...d, content: e.target.value }))}
                            className={inputCls + ' mt-1.5 resize-y'} style={{ borderColor: C.border }}
                            onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                            onBlur={e => e.currentTarget.style.borderColor = C.border}
                          />
                          <p className="text-[11px] mt-1 text-right" style={{ color: C.textTer }}>
                            {draft.content.length} / {KNOWLEDGE_MAX_CONTENT}
                          </p>
                        </div>
                        <div>
                          <label className="text-[11px] font-medium" style={{ color: C.textTer }}>
                            {t('as.keywords')} <span className="normal-case tracking-normal">{t('as.keywordsNote')}</span>
                          </label>
                          <input
                            type="text" value={draft.keywords}
                            placeholder={t('as.keywordsPh')}
                            onChange={e => setDraft(d => ({ ...d, keywords: e.target.value }))}
                            className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }}
                            onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                            onBlur={e => e.currentTarget.style.borderColor = C.border}
                          />
                          <p className="text-[11.5px] mt-1.5" style={{ color: C.textTer }}>
                            {t('as.keywordsHint')}
                          </p>
                        </div>
                        <div className="flex items-center gap-2 pt-1">
                          <button
                            type="button" onClick={submitDraft} disabled={kbBusy}
                            className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors active:scale-[0.97]"
                            style={{ background: C.text, color: '#0B0B0D' }}
                          >
                            {kbBusy ? t('as.saving') : draft.id ? t('as.update') : t('as.add')}
                          </button>
                          <button
                            type="button" onClick={() => { setDraftOpen(false); setDraft(emptyDraft()); setKbError(''); }}
                            className="px-4 h-9 text-[12.5px] font-medium rounded-full border transition-colors active:scale-[0.97]"
                            style={{ borderColor: C.border, color: C.textSec }}
                          >
                            {t('as.cancel')}
                          </button>
                        </div>
                      </motion.div>
                    )}
                  </AnimatePresence>

                  {/* La liste. */}
                  {knowledge === null ? (
                    <p className="text-[12.5px]" style={{ color: C.textTer }}>{t('as.loading')}</p>
                  ) : knowledge.length === 0 ? (
                    <div className="rounded-xl border border-dashed p-5 text-center" style={{ borderColor: C.border }}>
                      <p className="text-[12.5px]" style={{ color: C.textSec }}>{t('as.kbNone')}</p>
                      <p className="text-[12px] mt-1" style={{ color: C.textTer }}>
                        {t('as.kbNoneHint')}
                      </p>
                    </div>
                  ) : (
                    <ul className="space-y-2">
                      {knowledge.map(entry => (
                        <li
                          key={entry.id}
                          className="rounded-xl border p-3.5"
                          style={{ borderColor: C.border, background: 'rgba(255,255,255,0.02)' }}
                        >
                          <div className="flex items-start gap-3">
                            <div className="flex-1 min-w-0">
                              <div className="flex items-center gap-2 flex-wrap">
                                <span
                                  className="text-[11px] font-medium px-1.5 py-0.5 rounded"
                                  style={{ background: 'rgba(115,73,254,0.14)', color: '#B9A2FF' }}
                                >
                                  {KIND_META[entry.kind] ? t(KIND_META[entry.kind].label) : entry.kind}
                                </span>
                                {!entry.isActive && (
                                  <span className="text-[11px] " style={{ color: C.textTer }}>{t('as.inactive')}</span>
                                )}
                              </div>
                              <p className="text-[13px] font-medium mt-1.5 break-words" style={{ color: C.text }}>{entry.title}</p>
                              <p className="text-[12px] mt-1 leading-relaxed break-words" style={{ color: C.textSec }}>{entry.content}</p>
                              {entry.keywords?.length > 0 && (
                                <p className="text-[11.5px] mt-1.5" style={{ color: C.textTer }}>
                                  {entry.keywords.join(' · ')}
                                </p>
                              )}
                            </div>
                            <div className="flex items-center gap-1 flex-shrink-0">
                              <button
                                type="button" aria-label={t('as.edit')}
                                onClick={() => {
                                  setDraft({
                                    id: entry.id, kind: entry.kind, title: entry.title,
                                    content: entry.content, keywords: (entry.keywords ?? []).join(', '),
                                  });
                                  setDraftOpen(true);
                                  setKbError('');
                                }}
                                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/[0.06] transition-colors active:scale-[0.97]"
                              >
                                <Pencil size={13} style={{ color: C.textSec }} />
                              </button>
                              <button
                                type="button" aria-label={t('as.delete')}
                                onClick={() => setConfirmDelete(entry.id)}
                                className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-red-500/[0.10] transition-colors active:scale-[0.97]"
                              >
                                <Trash2 size={13} style={{ color: C.bad }} />
                              </button>
                            </div>
                          </div>

                          {/* Confirmation en place: une entrée effacée n'est pas
                              récupérable, mais une modale pour trois lignes de
                              FAQ serait disproportionnée. */}
                          <AnimatePresence initial={false}>
                            {confirmDelete === entry.id && (
                              <motion.div
                                initial={{ opacity: 0, y: -4 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0, y: -4 }}
                                transition={{ duration: 0.14, ease: [0.16, 1, 0.3, 1] }}
                                className="flex items-center gap-2 mt-3 pt-3"
                                style={{ borderTop: `1px solid ${C.border}` }}
                              >
                                <span className="text-[12px] flex-1" style={{ color: C.textSec }}>{t('as.deleteConfirm')}</span>
                                <button
                                  type="button" onClick={() => removeEntry(entry.id)} disabled={kbBusy}
                                  className="px-3 h-8 text-[12px] font-medium rounded-lg disabled:opacity-50 transition-colors active:scale-[0.97]"
                                  style={{ background: C.bad, color: '#FFF' }}
                                >
                                  {t('as.delete')}
                                </button>
                                <button
                                  type="button" onClick={() => setConfirmDelete(null)}
                                  className="w-8 h-8 rounded-lg flex items-center justify-center hover:bg-white/[0.06] transition-colors"
                                  aria-label={t('as.cancel')}
                                >
                                  <X size={13} style={{ color: C.textSec }} />
                                </button>
                              </motion.div>
                            )}
                          </AnimatePresence>
                        </li>
                      ))}
                    </ul>
                  )}

                  {(knowledge?.length ?? 0) >= KNOWLEDGE_MAX_ENTRIES && (
                    <p className="text-[12px]" style={{ color: C.textTer }}>
                      {t('as.kbFull', { n: KNOWLEDGE_MAX_ENTRIES })}
                    </p>
                  )}
                </div>
              </motion.div>
            )}
          </AnimatePresence>

          {/* Le réglage autorise l'audio des prochains appels ; il ne certifie pas
              qu'un enregistrement passé a été créé chez le fournisseur. */}
          <div className="flex items-start gap-3.5 px-4 py-4">
            <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-q2-obsidian">
              <ShieldCheck size={14} aria-hidden="true" className="text-q2-mist" />
            </div>
            <div className="min-w-0 flex-1">
              <p className="text-[13px] font-medium text-q2-mist">{t('as.record')}</p>
              <p className="mt-1 text-[12px] leading-relaxed text-q2-fog">
                {t('as.recordHint')}
              </p>
            </div>
            <Toggle label={t('as.record')} checked={recordCalls} onChange={saveRecordCalls}
              disabled={!settingsLoaded} busy={recordSaving}
              status={recordCalls === null ? (settingsError || recordError ? t('as.unavailable') : t('as.loading')) : undefined} />
          </div>
          {(settingsError || recordError) && (
            <p role="alert" className="px-4 pb-4 text-[12px] text-red-400">{settingsError || recordError}</p>
          )}

          {/* CONSERVATION. La politique publiée annonçait 90 jours sans que rien
              ne purge; la purge existe désormais et tourne chaque jour. Ce
              réglage est ce qui la pilote, côté client. */}
          <Row
            icon={Clock}
            label={t('as.retention')}
            hint={retentionIsDefault ? t('as.retDaysDefault', { n: retentionDefault }) : t('as.retDays', { n: retentionDays ?? retentionDefault })}
            onClick={() => { toggle('retention'); void loadRetention(); }}
          />
          <AnimatePresence initial={false}>
            {open === 'retention' && (
              <motion.div initial={{ height: 0, opacity: 0 }} animate={{ height: 'auto', opacity: 1 }} exit={{ height: 0, opacity: 0 }}
                transition={{ duration: 0.18 }} className="overflow-hidden" style={{ borderTop: `1px solid ${C.border}` }}>
                <div className="p-5 space-y-4">
                  <p className="text-[12px] leading-relaxed" style={{ color: C.textTer }}>
                    {t('as.retIntro')}
                  </p>

                  <div className="flex flex-wrap gap-2">
                    {RETENTION_PRESETS.map(p => {
                      const active = !retentionIsDefault && retentionDays === p.days;
                      return (
                        <button
                          key={p.days}
                          type="button"
                          onClick={() => { setRetentionDays(p.days); void saveRetention(p.days); }}
                          disabled={retentionSaving}
                          className="px-3.5 h-9 text-[12.5px] font-medium rounded-full border disabled:opacity-50 transition-colors active:scale-[0.97]"
                          style={{
                            borderColor: active ? C.accent : C.border,
                            background: active ? 'rgba(115,73,254,0.14)' : 'transparent',
                            color: active ? '#C4B2FF' : C.textSec,
                          }}
                        >
                          {t(p.label)}
                        </button>
                      );
                    })}
                  </div>

                  <div className="flex flex-wrap items-end gap-3">
                    <div className="flex-1 min-w-[160px]">
                      <label className="text-[11px] font-medium" style={{ color: C.textTer }}>
                        {t('as.retExact')}
                      </label>
                      <input
                        type="number" min={RETENTION_MIN} max={RETENTION_MAX}
                        value={retentionDays ?? retentionDefault}
                        onChange={e => { setRetentionDays(Number(e.target.value)); setRetentionIsDefault(false); }}
                        className={inputCls + ' mt-1.5'} style={{ borderColor: C.border }}
                        onFocus={e => e.currentTarget.style.borderColor = C.borderHi}
                        onBlur={e => e.currentTarget.style.borderColor = C.border}
                      />
                    </div>
                    <button
                      type="button"
                      onClick={() => saveRetention(retentionDays ?? retentionDefault)}
                      disabled={retentionSaving}
                      className="px-4 h-9 text-[12.5px] font-medium rounded-full disabled:opacity-50 transition-colors active:scale-[0.97]"
                      style={{ background: C.text, color: '#0B0B0D' }}
                    >
                      {retentionSaving ? t('as.saving') : t('as.apply')}
                    </button>
                    {retentionSaved && (
                      <span className="text-[12px] flex items-center gap-1" style={{ color: C.ok }}><Check size={13} /> {t('as.saved')}</span>
                    )}
                  </div>

                  <p className="text-[11.5px]" style={{ color: C.textTer }}>
                    {t('as.retRange', { min: RETENTION_MIN, max: RETENTION_MAX })}
                    {!retentionIsDefault && (
                      <>
                        {' '}
                        <button
                          type="button"
                          onClick={() => saveRetention(null)}
                          disabled={retentionSaving}
                          className="underline underline-offset-2 disabled:opacity-50 transition-colors"
                          style={{ color: C.textSec }}
                        >
                          {t('as.retReset', { n: retentionDefault })}
                        </button>
                      </>
                    )}
                  </p>

                  {retentionError && <p className="text-[12px]" style={{ color: C.bad }}>{retentionError}</p>}
                </div>
              </motion.div>
            )}
          </AnimatePresence>
        </Card>
      </section>

      {/* ─── Qwillio ─── */}
      <section>
        <SectionHead title="Qwillio" />
        <Card>
          <Row icon={Bot} label={t('acc.receptionist')}
               hint={t('acc.receptionistHint')}
               to="/dashboard/receptionist" />
          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={Sparkles} label={t('acc.planUsage')}
               hint={t('acc.planOf', { plan: planLabel })}
               badge={<span className="text-[11px]" style={{ color: C.textSec }}>{t('acc.manage')}</span>}
               to="/dashboard/billing" />
          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={CreditCard} label={t('acc.payment')}
               hint={t('acc.paymentHint')}
               to="/dashboard/billing" />
          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={Globe} label={t('acc.forwarding')}
               hint={t('acc.forwardingHint')}
               to="/dashboard/setup/call-forwarding" />
        </Card>
      </section>

      {/* ─── Préférences ─── */}
      <section>
        <SectionHead title={t('acc.prefs')} />
        <Card>
          <div className="px-5 py-4 flex flex-col sm:flex-row sm:items-center gap-3">
            <div className="flex-1 min-w-0">
              <label htmlFor="ui-language" className="text-[13.5px] font-medium" style={{ color: C.text }}>{t('acc.uiLang')}</label>
              <p className="text-[12px] mt-0.5" style={{ color: C.textSec }}>{t('acc.uiLangHint')}</p>
            </div>
            <select id="ui-language" value={lang} onChange={e => changeUiLang(e.target.value as PortalLang)}
              className={selectCls + ' sm:w-[180px]'} style={{ borderColor: C.border }}>
              <option value="fr">Français</option>
              <option value="nl">Nederlands</option>
              <option value="en">English</option>
            </select>
          </div>
          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={Shield} label={t('acc.privacy')}
               hint={exporting ? t('acc.privacyPreparing') : t('acc.privacyHint')}
               onClick={() => { if (!exporting) void handleExport(); }} />
          <div style={{ borderTop: `1px solid ${C.border}` }} />
          <Row icon={HelpCircle} label={t('acc.support')}
               hint={t('acc.supportHint')}
               to="/dashboard/support" />
        </Card>
      </section>

      {/* ─── Déconnexion ─── */}
      <section>
        <Card>
          <Row icon={LogOut} label={t('acc.logout')} danger onClick={logout} />
        </Card>
      </section>

      <p className="text-center text-[10.5px] pt-2" style={{ color: C.textTer }}>
        Qwillio · {user?.email}
      </p>
    </div>
  );
}
