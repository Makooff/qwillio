import { useCallback, useEffect, useRef, useState } from 'react';
import type { ReactNode } from 'react';
import { motion, AnimatePresence, useReducedMotion } from 'framer-motion';
import {
  ArrowUp, Mic, AudioLines, Plus,
  Loader2, Bot, Copy, Check, X, Lightbulb,
} from '../icons';
import api, { apiBaseUrl } from '../../services/api';
import VapiLiveCall, { prewarmLiveCall } from './VapiLiveCall';
import CallOrb from '../ui/CallOrb';
import { prepareCaptureSession } from './useVoicePreview';

const cn = (...c: (string | false | null | undefined)[]) => c.filter(Boolean).join(' ');

/** Modes the backend understands. Onboarding keeps its own tool to finish setup. */
type Mode = 'config' | 'onboarding' | 'receptionist';
interface Msg { role: 'user' | 'assistant'; content: string; activity?: Activity[] }

/**
 * Ce que l'assistant vient de faire, tel que le serveur l'envoie.
 *
 * Machine-lisible, et c'est voulu: le libellé s'écrit ici, où la langue de la
 * page est connue. Une phrase française fabriquée côté serveur s'afficherait
 * telle quelle à un client anglophone.
 */
interface Activity { tool: string; fields?: string[]; count?: number; ok?: boolean }

/**
 * The composer used to carry a mode switch — "Assistant" vs "Call test".
 * It was a second door to a room that already has one: the live-call card sits
 * directly above this chat and starts a REAL call with the receptionist. A
 * typed roleplay of a phone agent was never as good as phoning it, so the
 * switch only ever offered a worse version of something one tap away.
 *
 * The chat is now one thing: the setup assistant.
 */

function greetingFor(mode: Mode, isFr: boolean): string {
  if (mode === 'onboarding') {
    /* La première phrase POSE la première question au lieu de demander la
       permission de commencer. « On commence ? » coûtait un aller-retour pour
       n'apprendre rien: personne n'arrive sur cet écran pour répondre non. Elle
       annonce aussi ce qui va être demandé, parce qu'un questionnaire dont on
       ne voit pas la fin se quitte avant la fin. */
    return isFr
      ? 'Je remplis ta réceptionniste avec toi, en quatre questions : la voix qui répond, tes horaires, ce que tu proposes, et vers qui transférer un appel. Chaque réponse est enregistrée au fur et à mesure.\n\nOn commence par la voix. Tu la veux plutôt chaleureuse, posée, ou dynamique ?'
      : "I'll fill in your receptionist with you, in four questions: the voice that answers, your opening hours, what you offer, and who to transfer a call to. Every answer is saved as we go.\n\nLet's start with the voice. Would you rather it sounds warm, calm, or energetic?";
  }
  if (mode === 'receptionist') {
    return isFr
      ? 'Mode test : parle comme si tu appelais ton entreprise. Vas-y, dis « Allô ? »'
      : 'Test mode: talk as if you were calling your business. Go ahead, say "Hello?"';
  }
  return isFr
    ? 'Que veux-tu configurer ? Horaires, services, voix, FAQ… Parle ou écris.'
    : 'What would you like to set up? Hours, services, voice, FAQ… talk or type.';
}

/** Auto-stop for a take, so a forgotten recording never becomes a refused upload. */
const MAX_RECORDING_MS = 120_000;

/** MediaRecorder MIME, first one the browser actually supports. */
function pickAudioMime(): string {
  const candidates = ['audio/webm;codecs=opus', 'audio/webm', 'audio/mp4', 'audio/ogg;codecs=opus'];
  for (const c of candidates) {
    if (typeof MediaRecorder !== 'undefined' && MediaRecorder.isTypeSupported?.(c)) return c;
  }
  return '';
}

function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const r = new FileReader();
    // result is a data URL; strip the "data:...;base64," prefix.
    r.onload = () => resolve(String(r.result).split(',')[1] || '');
    r.onerror = () => reject(r.error);
    r.readAsDataURL(blob);
  });
}

/**
 * Le temps mort avant le premier mot.
 *
 * Trois points qui respirent, DANS la carte de réponse déjà posée, plutôt
 * qu'un rouet dans une carte à part. La différence n'est pas décorative: le
 * rouet annonçait « attendez », les points disent « elle écrit », et la carte
 * qu'ils occupent est celle que le texte va remplir, sans remplacement.
 *
 * Ils REBONDISSENT, l'un après l'autre (demande utilisateur). Le battement
 * d'opacité qu'ils faisaient avant se lisait comme les trois points qui
 * palpitent ensemble: une variation de valeur n'a pas de direction, donc
 * l'œil ne voyait pas passer la vague, il voyait clignoter un bloc. Un
 * déplacement, lui, se suit.
 *
 * Trois détails font la fluidité, et aucun n'est décoratif:
 *
 * 1. Le décalage de 0,14 s vaut moins que la durée d'un saut: quand le
 *    deuxième point décolle, le premier redescend encore. C'est ce
 *    chevauchement qui fait une vague; à décalage plus large on verrait trois
 *    sauts séparés, à décalage nul un seul mouvement.
 * 2. Deux courbes, pas une. La montée décélère (elle lutte contre la
 *    pesanteur), la descente accélère puis se pose. Une seule courbe
 *    symétrique donne le rebond en caoutchouc des chargeurs génériques.
 * 3. Un temps mort en fin de cycle (les images-clés s'arrêtent à 78 % de la
 *    durée) : sans lui la vague repart avant d'être finie et se brouille.
 *
 * `y` et `opacity` seulement: tous deux composés par le GPU, donc rien ne
 * remonte au calcul de mise en page pendant que la réponse arrive en flux.
 *
 * Une boucle, donc des keyframes: c'est le seul cas où elles valent mieux
 * qu'une transition, puisque rien ici n'est interruptible par l'utilisateur.
 */
/**
 * Ce que l'assistant vient de faire, sous ce qu'il vient de dire.
 *
 * Le chat racontait ses actions dans sa propre phrase, ou pas du tout: « c'est
 * noté » ne dit pas ce qui a été noté, et un enregistrement silencieux ne se
 * distingue pas d'un enregistrement raté. Le gérant rouvrait donc ses réglages
 * pour vérifier, ce qui annule l'intérêt d'avoir parlé à un assistant.
 *
 * Une LIGNE, pas des cartes. C'est un accusé de réception, pas un contenu: en
 * gris, en petit, sous la réponse, il se lit d'un coup d'œil et ne se lit pas
 * quand on ne le cherche pas. Trois bulles pour trois outils feraient l'inverse.
 *
 * Les lectures ne s'affichent pas. Consulter la configuration ou lister les
 * personnages ne change rien chez le client: l'annoncer ferait du bruit sur les
 * seules lignes qui comptent, celles qui ont ÉCRIT quelque chose.
 */
function ActivityTrail({ items, isFr }: { items: Activity[]; isFr: boolean }) {
  /** Le nom d'un champ, dans la langue de la page. */
  const fieldLabel = (f: string): string => {
    const fr: Record<string, string> = {
      hours: 'horaires',
      items: 'services et tarifs',
      faq: 'FAQ',
      personalityNotes: 'ton',
      personalityPreset: 'ton',
      characterId: 'voix',
      transferNumber: 'numéro de transfert',
    };
    const en: Record<string, string> = {
      hours: 'hours',
      items: 'services and prices',
      faq: 'FAQ',
      personalityNotes: 'tone',
      personalityPreset: 'tone',
      characterId: 'voice',
      transferNumber: 'transfer number',
    };
    return (isFr ? fr : en)[f] ?? f;
  };

  const lines = items.map(a => {
    if (a.tool === 'update_config') {
      const fields = a.fields ?? [];
      // Sans champ nommé, rien n'a été écrit: la ligne mentirait.
      if (!fields.length) return null;
      const named = fields.map(fieldLabel).join(', ');
      return isFr ? `${named} enregistré${fields.length > 1 ? 's' : ''}` : `${named} saved`;
    }
    if (a.tool === 'answer_knowledge_gap') {
      if (!a.ok) return null;
      return isFr ? 'Réponse ajoutée à la base de connaissances' : 'Answer added to the knowledge base';
    }
    if (a.tool === 'complete_onboarding' && a.ok) {
      return isFr ? 'Configuration terminée' : 'Setup complete';
    }
    return null;
  }).filter((l): l is string => l !== null);

  if (!lines.length) return null;

  return (
    <div className="mt-1.5 flex flex-col gap-0.5">
      {lines.map((line, i) => (
        <span key={i} className="flex items-center gap-1.5 text-[12.5px] leading-tight text-portal-sec">
          <Check size={11} className="shrink-0" />
          {line}
        </span>
      ))}
    </div>
  );
}

function ThinkingDots({ reduceMotion }: { reduceMotion: boolean }) {
  return (
    <span className="flex items-center gap-1 py-1" aria-label="…">
      {[0, 1, 2].map(i => (
        <motion.span
          key={i}
          className="h-1.5 w-1.5 rounded-full"
          style={{ background: '#A1A1A8' }}
          animate={reduceMotion ? { y: 0, opacity: 0.6 } : { y: [0, -5, 0], opacity: [0.4, 1, 0.4] }}
          transition={reduceMotion ? { duration: 0 } : {
            duration: 0.9,
            times: [0, 0.42, 0.78],
            ease: [[0.22, 1, 0.36, 1], [0.5, 0, 0.7, 1]],
            repeat: Infinity,
            delay: i * 0.14,
          }}
        />
      ))}
    </span>
  );
}

/**
 * La transcription, montrée pour ce qu'elle est: des mots qui s'écrivent.
 *
 * C'était un rouet, qui ne disait ni ce qu'on attendait ni combien il en
 * restait. Trois traits de longueurs inégales, balayés par une lueur qui
 * avance de gauche à droite, donnent la seule chose vraie qu'on puisse
 * montrer: du texte en train de se former, dans le sens de la lecture.
 */
function TranscribingCard({ isFr, reduceMotion }: { isFr: boolean; reduceMotion: boolean }) {
  const widths = ['62%', '86%', '44%'];
  return (
    <motion.div
      className="flex justify-start"
      initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
      animate={{ opacity: 1, y: 0, scale: 1 }}
      transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
      style={{ transformOrigin: 'bottom left' }}
      aria-live="polite"
    >
      <div
        className="w-[72%] px-3.5 py-2.5"
        style={{
          borderRadius: 16,
          // Même gris que les cartes de messages: c'en est une, en attente.
          background: 'rgba(255,255,255,0.03)',
          border: '1px solid rgba(255,255,255,0.07)',
        }}
      >
        <div className="flex items-center gap-1.5 mb-2">
          <Mic size={12} style={{ color: '#A1A1A8' }} aria-hidden="true" />
          <span className="text-[12px]" style={{ color: '#A1A1A8' }}>
            {isFr ? 'Transcription…' : 'Transcribing…'}
          </span>
        </div>
        <div className="space-y-1.5" aria-hidden="true">
          {widths.map((w, i) => (
            <div key={i} className="h-2 rounded-full overflow-hidden" style={{ width: w, background: 'rgba(255,255,255,0.07)' }}>
              {!reduceMotion && (
                <motion.div
                  className="h-full w-1/2"
                  style={{ background: 'linear-gradient(90deg, transparent, rgba(255,255,255,0.30), transparent)' }}
                  animate={{ x: ['-100%', '300%'] }}
                  transition={{ duration: 1.25, repeat: Infinity, ease: 'linear', delay: i * 0.12 }}
                />
              )}
            </div>
          ))}
        </div>
      </div>
    </motion.div>
  );
}

/**
 * Recording visualizer + timer, driven by the real microphone level so you can
 * tell at a glance whether anything is being captured. The bars used to be
 * Math.random(), which looked alive even when the mic was dead.
 */
function VoiceViz({ isFr, analyser, preview }: { isFr: boolean; analyser: AnalyserNode | null; preview: string }) {
  const BARS = 32;
  const [t, setT] = useState(0);
  const [levels, setLevels] = useState<number[]>(() => Array(BARS).fill(0));

  /* Le SDK vocal et la config de l'appel, préparés dès que la conversation est
     à l'écran, et non au moment où l'on presse le bouton.
     Le panneau d'appel ne se monte qu'à l'ouverture, et il compose aussitôt:
     son propre préchargement tombait donc en plein sur le chemin critique, et
     l'utilisateur attendait cinq à dix secondes que 764 ko de SDK WebRTC et un
     aller-retour serveur se terminent avant d'entendre quoi que ce soit.
     Le coût est d'une requête par conversation ouverte, et c'est aussi ce qui
     absorbe le réveil du serveur quand il dormait. */
  useEffect(() => {
    // Les DEUX voix joignables depuis cet écran: la réceptionniste (bouton du
    // bandeau) et l'assistant de configuration (bouton du composeur). N'en
    // préparer qu'une laissait l'autre payer l'attente entière.
    prewarmLiveCall('/my-dashboard/voice/live-config');
    prewarmLiveCall('/my-dashboard/assistant/voice-config');
  }, []);

  useEffect(() => {
    const id = setInterval(() => setT(v => v + 1), 1000);
    return () => clearInterval(id);
  }, []);

  useEffect(() => {
    if (!analyser) return;
    const data = new Uint8Array(analyser.frequencyBinCount);
    let raf = 0;
    const tick = () => {
      analyser.getByteFrequencyData(data);
      const step = Math.floor(data.length / BARS) || 1;
      const next: number[] = [];
      for (let i = 0; i < BARS; i++) {
        let sum = 0;
        for (let j = 0; j < step; j++) sum += data[i * step + j] || 0;
        next.push(sum / step / 255);
      }
      setLevels(next);
      raf = requestAnimationFrame(tick);
    };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [analyser]);

  const mm = String(Math.floor(t / 60)).padStart(2, '0');
  const ss = String(t % 60).padStart(2, '0');

  return (
    <div className="flex flex-col items-center justify-center w-full py-3">
      <div className="flex items-center gap-2 mb-2">
        <span className="h-2 w-2 rounded-full bg-red-500 animate-pulse" />
        <span className="font-mono text-xs text-portal-sec">{mm}:{ss}</span>
        <span className="text-[12px] text-portal-ter">{isFr ? '· parlez…' : '· speak…'}</span>
      </div>

      {/* Les mots pendant qu'ils sont dits.
          Ce texte est un APERÇU, pas la transcription: il vient du moteur du
          navigateur, tandis que le message envoyé vient de Whisper, à la fin.
          Les deux peuvent différer d'un mot, et c'est le prix à payer pour voir
          quelque chose s'écrire tout de suite plutôt que d'attendre en regardant
          des barres bouger.
          `aria-live="polite"` pour que le lecteur d'écran suive sans couper la
          parole, et un plafond de hauteur pour qu'une longue dictée ne pousse
          jamais les boutons hors de l'écran. */}
      {preview && (
        <p
          aria-live="polite"
          className="w-full max-h-24 overflow-y-auto px-4 pb-2 text-center text-[14px] font-light leading-relaxed text-portal-sec"
        >
          {preview}
        </p>
      )}

      <div className="w-full h-8 flex items-center justify-center gap-0.5 px-4" aria-hidden="true">
        {levels.map((v, i) => (
          <span
            key={i}
            className="w-0.5 rounded-full bg-white/40"
            style={{ height: `${Math.max(8, v * 100)}%`, transition: 'height 80ms linear' }}
          />
        ))}
      </div>
    </div>
  );
}

/**
 * The setup assistant: configure the receptionist by talking to it.
 *
 * Guided when nothing is configured yet, free-form once it is — the app decides
 * which from `setupComplete`, so that is one choice the user never makes.
 *
 * Three ways in, all landing on the same assistant: type, dictate into the
 * field, or open a spoken session with the voice button. Testing the
 * receptionist is NOT one of them: that is a real call, and it has its own card
 * above this panel.
 */
export default function AssistantChat({
  isFr = true, onConfigChanged, initialMode = 'config', lockMode = false, onCompleted,
  businessName, planLabel, isTrial = false, phone, quota, showHeader = true,
  setupComplete = true, onItemsExtracted, numberBadge, avatarUrl,
  variant = 'page', onClose,
}: {
  /** `panel`: rempli dans le panneau global, sans bord ni hauteur propre. */
  variant?: 'page' | 'panel';
  /** Dans le panneau global, la croix qui le referme, posée dans l'entête. */
  onClose?: () => void;
  isFr?: boolean;
  onConfigChanged?: () => void;
  /** Mode to open in. Defaults to config, the dashboard's use. */
  initialMode?: Mode;
  /** Hides the intro card, for first-time setup where it would repeat the page. */
  lockMode?: boolean;
  /** Onboarding mode: the assistant considers first-time setup finished. */
  onCompleted?: () => void;
  /** Portrait du personnage choisi, affiché à la place de l'icône générique. */
  avatarUrl?: string | null;
  /** Identity shown in the chat header, so the panel says who you are talking to. */
  businessName?: string;
  planLabel?: string;
  isTrial?: boolean;
  phone?: string | null;
  /* Pastille posée à GAUCHE de l'icône « copier », sur la ligne du numéro.
     L'état du transfert appartient à la page, pas au chat: le chat se
     contente de lui prêter la place où on le cherche des yeux. */
  numberBadge?: ReactNode;
  /** Included-minutes gauge. Receptionist-specific, so it lives here and nowhere else. */
  quota?: { used: number; total: number };
  /**
   * The dashboard wants the identity header; onboarding does not, because the
   * page around it already introduces the step and there is no number yet.
   */
  showHeader?: boolean;
  /**
   * Whether the receptionist is already configured. Decides, on the user's
   * behalf, whether the assistant walks them through setup or takes free-form
   * instructions. Defaults to true so an unconfigured caller never gets the
   * guided path by accident.
   */
  setupComplete?: boolean;
  /**
   * Receives the price lines read out of a photo, once the user has confirmed
   * them. Nothing is written to the configuration without that confirmation.
   */
  onItemsExtracted?: (items: { category: string; name: string; price: string }[]) => void;
}) {
  const reduceMotion = !!useReducedMotion();
  const [mode, setMode] = useState<Mode>(initialMode);
  const [messages, setMessages] = useState<Msg[]>([{ role: 'assistant', content: greetingFor(initialMode, isFr) }]);
  /* LA SALUTATION SUIT LA LANGUE, même quand celle-ci arrive après le premier
     rendu. `isFr` vient de la langue de l'agent, elle-même lue dans les
     réglages: au montage elle vaut donc « anglais » par défaut, et un état
     initial fige cette valeur pour toujours. Un client francophone ouvrait la
     page sur « What would you like to set up? » suivi d'une conversation en
     français.
     La réécriture ne vise QUE le fil intact: dès qu'on lui a parlé, la
     conversation appartient à l'utilisateur et rien n'y est réécrit. */
  useEffect(() => {
    setMessages(m => (
      m.length === 1 && m[0].role === 'assistant'
        ? [{ role: 'assistant', content: greetingFor(mode, isFr) }]
        : m
    ));
  }, [isFr, mode]);
  const [input, setInput] = useState('');
  const [sending, setSending] = useState(false);
  const [listening, setListening] = useState(false);
  /* Ce que le NAVIGATEUR entend, montré pendant que ça se dit. Whisper reste
     seul juge du texte envoyé: cet aperçu est jeté à l'arrêt de la dictée. */
  const [livePreview, setLivePreview] = useState('');
  const speechRef = useRef<any>(null);
  const [micSupported, setMicSupported] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const [copied, setCopied] = useState(false);
  // Shown once per browser. localStorage can throw in a restricted webview,
  // and a crash here would take the panel down, so it is guarded.
  /* L'échec de l'appel test, remonté par la pilule de l'en-tête.
     Il vit ici et pas dans le bouton: rendu à l'intérieur, il élargissait un
     bloc « ne pas rétrécir » et poussait le titre hors de l'écran sur un
     téléphone. Sur sa propre ligne, il a toute la largeur du panneau. */
  const [callError, setCallError] = useState<{ message: string; detail: string | null } | null>(null);
  const handleCallError = useCallback(
    (message: string | null, detail: string | null) =>
      setCallError(message ? { message, detail } : null),
    [],
  );
  /* L'appel test en cours, et le niveau de la voix de l'agent : de quoi faire
     vivre le rond de l'appel (ui/CallOrb) au-dessus de la conversation, comme
     sur le site et dans la pub. La pilule reste le bouton ; le rond montre. */
  const [testCall, setTestCall] = useState(false);
  const [testLevel, setTestLevel] = useState(0);
  const handleTestLevel = useCallback((l: number, speaking: boolean) => setTestLevel(speaking ? l : 0), []);
  const [showIntro, setShowIntro] = useState(() => {
    try { return localStorage.getItem('qw.chatIntroSeen') !== '1'; } catch { return false; }
  });
  const [extracting, setExtracting] = useState(false);
  // Held until confirmed. Writing a customer's price list straight from an OCR
  // pass nobody has read is exactly the kind of silent change to avoid.
  const [pendingItems, setPendingItems] = useState<{ category: string; name: string; price: string }[] | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);

  const dismissIntro = () => {
    setShowIntro(false);
    try { localStorage.setItem('qw.chatIntroSeen', '1'); } catch { /* it reappears next time, harmless */ }
  };
  const [analyser, setAnalyser] = useState<AnalyserNode | null>(null);
  /**
   * Language YOU dictate in. Deliberately separate from `isFr`, which is the
   * language the receptionist uses with callers: a Belgian owner routinely
   * speaks French to configure an English-speaking agent. Defaults to French
   * and is remembered per browser.
   */
  /** Spoken configuration session, opened from the composer's voice button. */
  const [voiceOpen, setVoiceOpen] = useState(false);
  /* La langue de dictée SUIT LE COMPTE (demande utilisateur).
   *
   * C'était un réglage à part, avec son bouton « FR / EN » dans la barre
   * d'actions et sa mémoire par navigateur. L'argument d'origine — on peut
   * configurer un agent anglophone en parlant français — décrit un cas de
   * figure que personne ne rencontre: on parle la langue de son entreprise, et
   * c'est celle que le compte porte déjà.
   * Le bouton coûtait donc une décision à chaque visite pour un cas rare, et
   * une mauvaise valeur retenue faisait transcrire du français en anglais.
   * Une donnée qu'on peut déduire ne se demande pas. */
  const dictationLang: 'fr' | 'en' = isFr ? 'fr' : 'en';

  const scrollRef = useRef<HTMLDivElement>(null);
  const taRef = useRef<HTMLTextAreaElement>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const audioCtxRef = useRef<AudioContext | null>(null);
  // Set when the user cancels, so onstop discards instead of transcribing.
  const abortRef = useRef(false);
  const maxDurationRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearMaxDuration = () => {
    if (maxDurationRef.current) clearTimeout(maxDurationRef.current);
    maxDurationRef.current = null;
  };

  useEffect(() => {
    setMicSupported(
      typeof navigator !== 'undefined' &&
      !!navigator.mediaDevices?.getUserMedia &&
      typeof MediaRecorder !== 'undefined',
    );
  }, []);

  // Release the mic and the audio graph if the panel unmounts mid-recording.
  // The abort flag has to be set first: stop() fires onstop, which would
  // otherwise build the blob, call the API and setState on a dead component.
  useEffect(() => () => {
    abortRef.current = true;
    if (maxDurationRef.current) clearTimeout(maxDurationRef.current);
    try { recorderRef.current?.stop(); } catch { /* noop */ }
    streamRef.current?.getTracks().forEach(t => t.stop());
    void audioCtxRef.current?.close().catch(() => { /* noop */ });
  }, []);
  useEffect(() => {
    scrollRef.current?.scrollTo({ top: scrollRef.current.scrollHeight, behavior: 'smooth' });
  }, [messages, sending, listening]);

  const copyPhone = () => {
    if (!phone) return;
    // clipboard is undefined outside a secure origin, and writeText rejects
    // when permission is denied. Only claim success once it actually copied,
    // otherwise the tick appeared while nothing had been put on the clipboard.
    const write = navigator.clipboard?.writeText(phone);
    if (!write) {
      notify('Copie impossible ici. Sélectionnez le numéro à la main.',
             'Cannot copy here. Select the number manually.');
      return;
    }
    write.then(() => {
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }).catch(() => notify(
      'Copie refusée par le navigateur. Sélectionnez le numéro à la main.',
      'The browser refused the copy. Select the number manually.',
    ));
  };

  /**
   * L'envoi, en flux.
   *
   * La réponse arrivait d'un bloc: plusieurs secondes de rouet sur un texte qui
   * commence pourtant à sortir au bout de quelques centaines de millisecondes.
   * La carte de réponse est donc posée VIDE tout de suite, à l'instant du
   * tap, et se remplit mot à mot. Il n'y a plus d'attente à signaler puisqu'il
   * n'y a plus d'attente: la place de la réponse est prise avant qu'elle
   * existe, ce que font Gemini et ChatGPT.
   *
   * `fetch` et non axios: axios rend le corps une fois complet, il ne sait pas
   * servir un flux.
   */
  const send = async (text: string) => {
    const trimmed = text.trim();
    if (!trimmed || sending) return;
    const next: Msg[] = [...messages, { role: 'user', content: trimmed }];
    // La carte vide EST l'indicateur d'attente. Elle est déjà à sa place, à sa
    // largeur minimale, et le texte l'agrandit au lieu de la remplacer.
    setMessages([...next, { role: 'assistant', content: '' }]);
    setInput('');
    if (taRef.current) taRef.current.style.height = 'auto';
    setSending(true);

    /* On ne réécrit que la DERNIÈRE carte, et seulement si elle est bien celle
       de la réceptionniste: entre deux fragments, l'utilisateur a pu déclencher
       autre chose qui ajoute un message. */
    const appendToLast = (fn: (current: string) => string) => setMessages(m => {
      const i = m.length - 1;
      if (i < 0 || m[i].role !== 'assistant') return m;
      const copy = m.slice();
      copy[i] = { ...copy[i], content: fn(copy[i].content) };
      return copy;
    });

    let received = false;
    try {
      const res = await fetch(`${apiBaseUrl}/my-dashboard/assistant/chat/stream`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          Authorization: `Bearer ${localStorage.getItem('token') || ''}`,
        },
        body: JSON.stringify({ mode, messages: next }),
      });
      if (!res.ok || !res.body) throw new Error('stream_unavailable');

      const reader = res.body.getReader();
      const decoder = new TextDecoder();
      /* Le reliquat entre deux chunks: un chunk réseau coupe volontiers un
         événement en deux. Sans ce tampon, on perd des mots au hasard. */
      let buffer = '';
      for (;;) {
        const { value, done } = await reader.read();
        if (done) break;
        buffer += decoder.decode(value, { stream: true });
        let nl: number;
        while ((nl = buffer.indexOf('\n')) !== -1) {
          const line = buffer.slice(0, nl).trim();
          buffer = buffer.slice(nl + 1);
          if (!line.startsWith('data:')) continue;
          let payload: any;
          try { payload = JSON.parse(line.slice(5)); } catch { continue; }
          if (payload.error) throw new Error(payload.error);
          if (typeof payload.delta === 'string' && payload.delta) {
            received = true;
            appendToLast(c => c + payload.delta);
          }
          if (payload.activity) {
            /* Rangée sur la carte en cours, pas ajoutée comme un message: c'est
               un attribut de CETTE réponse, et une carte de plus par outil
               ferait trois bulles là où l'assistant a dit une phrase. */
            setMessages(m => {
              const i = m.length - 1;
              if (i < 0 || m[i].role !== 'assistant') return m;
              const copy = m.slice();
              copy[i] = { ...copy[i], activity: [...(copy[i].activity ?? []), payload.activity] };
              return copy;
            });
          }
          if (payload.done) {
            if (payload.configChanged) onConfigChanged?.();
            if (payload.completed) onCompleted?.();
          }
        }
      }
      /* Zéro fragment alors que le flux s'est ouvert puis fermé sans erreur. Le
         serveur émet désormais toujours sa réponse, repli compris, donc ce cas
         est devenu anormal — et ce n'est PAS un défaut de compréhension:
         l'ancien texte accusait le gérant d'une panne qui ne venait pas de lui. */
      if (!received) {
        appendToLast(c => c || (isFr
          ? 'Je n’ai pas pu répondre. Réessayez dans un instant.'
          : 'I couldn’t answer. Please try again in a moment.'));
      }
    } catch {
      // La carte vide resterait vide, donc muette. On y écrit l'échec plutôt
      // que d'en ajouter une seconde sous une bulle sans contenu.
      appendToLast(c => c || (isFr
        ? 'Une erreur est survenue. Réessayez.'
        : 'Something went wrong. Please try again.'));
    } finally {
      setSending(false);
    }
  };

  /** Surface a problem in the thread. Silence was the old behaviour and it read as "broken". */
  const notify = (fr: string, en: string) =>
    setMessages(m => [...m, { role: 'assistant', content: isFr ? fr : en }]);

  /**
   * L'aperçu en direct, par le moteur du navigateur.
   *
   * Il N'EST PAS la transcription: le message envoyé vient de Whisper, à la fin
   * de l'enregistrement, comme avant. Celui-ci ne sert qu'à voir les mots
   * apparaître pendant qu'on parle, au lieu de fixer des barres qui bougent.
   * La distinction porte tout: le moteur du navigateur n'existe pas sur Firefox
   * et se trompe plus souvent, ce qui serait rédhibitoire pour un message
   * envoyé, et sans conséquence pour un aperçu qu'on jette.
   *
   * Tout échoue en silence: pas de moteur, pas d'aperçu, et la dictée se
   * comporte exactement comme aujourd'hui.
   */
  const startLivePreview = () => {
    const Recognition: any =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!Recognition) return;
    try {
      const engine = new Recognition();
      engine.lang = dictationLang === 'fr' ? 'fr-FR' : 'en-US';
      engine.continuous = true;
      engine.interimResults = true;
      /* Les résultats arrivent par tranches, chacune définitive ou provisoire.
         On recompose la phrase entière à chaque fois plutôt que d'accumuler:
         une tranche provisoire est REMPLACÉE par sa version définitive, et
         concaténer ferait bégayer le texte à l'écran. */
      engine.onresult = (event: any) => {
        let phrase = '';
        for (let i = 0; i < event.results.length; i++) phrase += event.results[i][0].transcript;
        setLivePreview(phrase.trim());
      };
      engine.onerror = () => { /* l'aperçu disparaît, la dictée continue */ };
      engine.start();
      speechRef.current = engine;
    } catch {
      /* Un moteur indisponible ne doit pas empêcher d'enregistrer. */
    }
  };

  const stopLivePreview = () => {
    try { speechRef.current?.stop(); } catch { /* déjà arrêté */ }
    speechRef.current = null;
    setLivePreview('');
  };

  const releaseMic = () => {
    stopLivePreview();
    streamRef.current?.getTracks().forEach(t => t.stop());
    streamRef.current = null;
    void audioCtxRef.current?.close().catch(() => { /* noop */ });
    audioCtxRef.current = null;
    setAnalyser(null);
  };

  const transcribe = async (blob: Blob, mimeType: string) => {
    // Its own flag, not `sending`: transcribe hands the text to send(), which
    // bails out when `sending` is already set. Sharing one flag meant the
    // transcript could be silently dropped instead of sent.
    setTranscribing(true);
    try {
      const audio = await blobToBase64(blob);
      const { data } = await api.post('/my-dashboard/assistant/transcribe', {
        audio,
        mimeType,
        // The dictation language is the language YOU speak to the assistant.
        // It is deliberately not `agentLanguage`, which is the language the
        // receptionist speaks to callers. Conflating the two is what made
        // French dictation transcribe as English.
        language: dictationLang,
      });
      const text = (data?.text || '').trim();
      if (!text) {
        notify("Je n'ai rien entendu. Réessayez en parlant plus près du micro.",
               'I did not hear anything. Try again, closer to the mic.');
        return;
      }
      await send(text);
    } catch (err: any) {
      const code = err?.response?.data?.error;
      if (code === 'transcription_unavailable') {
        notify('La transcription vocale n’est pas configurée sur ce compte. Écrivez votre message.',
               'Voice transcription is not configured on this account. Please type instead.');
      } else if (code === 'audio_too_large') {
        notify('Enregistrement trop long. Faites des phrases plus courtes.',
               'Recording too long. Try shorter takes.');
      } else {
        notify('La transcription a échoué. Réessayez, ou écrivez votre message.',
               'Transcription failed. Try again, or type your message.');
      }
    } finally {
      setTranscribing(false);
    }
  };

  /** Read a price list out of a photo, then show it for confirmation. */
  const handleFile = async (file: File) => {
    if (!file.type.startsWith('image/')) {
      notify('Envoyez une photo (JPEG, PNG ou HEIC).', 'Please send a photo (JPEG, PNG or HEIC).');
      return;
    }
    setExtracting(true);
    try {
      const image = await blobToBase64(file);
      const { data } = await api.post('/my-dashboard/assistant/extract-items', {
        image,
        mimeType: file.type,
      });
      const items: { category: string; name: string; price: string }[] = data?.items || [];
      if (!items.length) {
        notify("Je n'ai trouvé aucun tarif sur cette image. Essayez une photo plus nette, ou cadrée sur la grille de prix.",
               'I found no prices in that image. Try a sharper photo, or one framed on the price list.');
        return;
      }
      // Shown, not written. A customer's configuration is not something to
      // modify on the strength of an OCR pass nobody has looked at.
      const preview = items.slice(0, 30).map(i => `· ${i.name}${i.price ? ` : ${i.price}` : ''}`).join('\n');
      setPendingItems(items);
      setMessages(m => [...m, { role: 'assistant', content: isFr
        ? `J'ai lu ${items.length} ligne${items.length > 1 ? 's' : ''} :\n\n${preview}${items.length > 30 ? `\n\n…et ${items.length - 30} de plus.` : ''}\n\nJe les ajoute à votre base de connaissances ?`
        : `I read ${items.length} line${items.length > 1 ? 's' : ''}:\n\n${preview}${items.length > 30 ? `\n\n…and ${items.length - 30} more.` : ''}\n\nShall I add them to your knowledge base?` }]);
    } catch (err: any) {
      const code = err?.response?.data?.error;
      notify(
        code === 'extraction_unavailable'
          ? "La lecture d'image n'est pas configurée sur ce compte."
          : code === 'image_too_large'
            ? 'Image trop lourde. Réduisez-la avant de renvoyer.'
            : code === 'extraction_rate_limited'
              ? 'Trop d’envois d’un coup. Réessayez dans une minute.'
              : "La lecture de l'image a échoué. Réessayez.",
        code === 'extraction_unavailable'
          ? 'Image reading is not configured on this account.'
          : code === 'image_too_large'
            ? 'Image too large. Shrink it and try again.'
            : code === 'extraction_rate_limited'
              ? 'Too many uploads at once. Try again in a minute.'
              : 'Reading the image failed. Please try again.',
      );
    } finally {
      setExtracting(false);
      if (fileRef.current) fileRef.current.value = '';
    }
  };

  const startRecording = async () => {
    if (!micSupported) {
      notify('Votre navigateur ne permet pas l’enregistrement audio. Écrivez votre message.',
             'Your browser cannot record audio. Please type instead.');
      return;
    }
    try {
      prepareCaptureSession();
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;

      // Real level meter, so the visualizer reflects the actual mic.
      const Ctx: typeof AudioContext =
        (window as any).AudioContext || (window as any).webkitAudioContext;
      if (Ctx) {
        const ctx = new Ctx();
        audioCtxRef.current = ctx;
        const node = ctx.createAnalyser();
        node.fftSize = 128;
        ctx.createMediaStreamSource(stream).connect(node);
        setAnalyser(node);
      }

      startLivePreview();

      const mimeType = pickAudioMime();
      const rec = new MediaRecorder(stream, mimeType ? { mimeType } : undefined);
      chunksRef.current = [];
      abortRef.current = false;

      rec.ondataavailable = e => { if (e.data.size) chunksRef.current.push(e.data); };
      rec.onerror = () => {
        clearMaxDuration();
        setListening(false);
        releaseMic();
        notify('L’enregistrement a échoué. Réessayez.', 'Recording failed. Please try again.');
      };
      rec.onstop = () => {
        clearMaxDuration();
        setListening(false);
        const type = rec.mimeType || mimeType || 'audio/webm';
        const blob = new Blob(chunksRef.current, { type });
        chunksRef.current = [];
        releaseMic();
        if (abortRef.current) return;
        if (blob.size > 0) void transcribe(blob, type.split(';')[0]);
      };

      recorderRef.current = rec;
      rec.start();
      setListening(true);

      // Close the take on its own rather than letting it grow until the upload
      // is refused for size. Two minutes is far past any dictation.
      maxDurationRef.current = setTimeout(() => {
        if (recorderRef.current?.state !== 'recording') return;
        notify('Enregistrement arrêté après 2 minutes. Je transcris ce que j’ai.',
               'Recording stopped after 2 minutes. Transcribing what I have.');
        stopRecording();
      }, MAX_RECORDING_MS);
    } catch (err: any) {
      releaseMic();
      setListening(false);
      const denied = err?.name === 'NotAllowedError' || err?.name === 'SecurityError';
      notify(
        denied
          ? 'Accès au micro refusé. Autorisez le micro dans votre navigateur, puis réessayez.'
          : 'Micro indisponible. Vérifiez qu’aucune autre application ne l’utilise.',
        denied
          ? 'Microphone access denied. Allow the mic in your browser, then try again.'
          : 'Microphone unavailable. Check that no other app is using it.',
      );
    }
  };

  /** Stop and transcribe. */
  const stopRecording = () => {
    abortRef.current = false;
    try { recorderRef.current?.stop(); } catch { /* noop */ }
  };

  /** Stop and throw the take away. */
  const cancelRecording = () => {
    abortRef.current = true;
    try { recorderRef.current?.stop(); } catch { /* noop */ }
  };

  const hasContent = input.trim() !== '';

  /**
   * Open a spoken conversation with the SETUP assistant.
   *
   * Not the receptionist: that one is one tap above, in its own card, and it
   * answers callers. This one changes settings, and it runs on the same voice
   * stack so configuring the agent never feels worse than the agent itself.
   */
  const startVoiceSession = () => {
    setVoiceOpen(true);
  };
  /** Brand violet — the setup assistant is the only identity this chat has now. */
  const activeColor = '#F5F5F7';

  return (
    /* La hauteur se déduit de la place DISPONIBLE, pas d'une fraction de
       l'écran.
     *
     * `76vh` mesurait l'écran entier, sans rien retirer de ce qui l'occupe
     * déjà: l'entête collante en haut, la barre flottante en bas, les marges de
     * la page. La carte dépassait donc, et son composeur — la seule chose qu'on
     * vient y faire — se retrouvait sous la barre du bas (retour utilisateur).
     *
     * `dvh` et non `vh`: sur iOS, `vh` compte la zone cachée par la barre
     * d'adresse, ce qui rajoutait la hauteur de cette barre à l'erreur.
     * Le plancher garde la carte utilisable sur un petit écran en paysage. */
    <div
      /* Le fond du chat est celui de la PAGE (demande utilisateur): la carte
         ne se distingue plus par sa valeur mais par son filet. C'est ce qui
         permet aux cartes de messages, elles, de prendre le gris des rangées
         du hub juste en dessous: deux gris différents pour deux niveaux, au
         lieu de trois valeurs qui se disputaient la même profondeur. */
      className={`bg-[#0a0a0a] overflow-hidden flex flex-col ${
        variant === 'panel'
          ? 'h-full'
          : `rounded-2xl border border-white/[0.08] ${showHeader
          /* Au TÉLÉPHONE: 68 px d'entête réservés en haut de `main`, 84 px pour
             la barre flottante (20 px de marge + 64 px de haut), 8 px de
             respiration. Le titre du groupe suivant tombe alors DERRIÈRE la
             barre, ce qui est exactement l'effet demandé: on sait qu'il y a une
             suite sans qu'elle prenne de la place. Le plancher garde la carte
             utilisable sur un petit écran en paysage.
             À partir de `lg`: la carte descend JUSQU'EN BAS de la fenêtre
             (demande utilisateur: « met en plein écran le chat »). Ni entête
             mobile ni barre flottante à cette largeur, il ne reste que les
             32 px de marge de `<main>` (`md:p-8`) en haut et en bas, d'où
             `100dvh - 64px`. Le parent colle à `lg:top-8`, la MÊME valeur:
             collée ou non, la carte occupe le même rectangle, et rien ne saute
             au défilement.
             En CLASSES et non en `style`: une hauteur par point de rupture,
             ce qu'un style en ligne ne sait pas exprimer, et qu'il écraserait. */
          ? 'h-[max(320px,calc(100dvh-160px))] lg:h-[calc(100dvh-64px)]'
          /* Sans entête, c'est l'inscription: la carte est le SEUL contenu de
             l'écran, et 480 px en dur y laissaient une fenêtre de trois
             messages au milieu du vide. Elle prend maintenant la hauteur
             disponible, avec un plancher pour le paysage sur téléphone et un
             plafond pour que la ligne de saisie ne parte pas à un mètre du
             texte sur un grand écran. */
          : 'h-[max(420px,min(72dvh,720px))]'}`
      }`}
    >
      {/* Header: who you are talking to, the AI number, and the live test call.
          This is the page's identity block, kept here so the panel is
          self-describing and the page above it carries no duplicate. */}
      {showHeader && (
      <div className="px-4 py-3 border-b border-white/[0.06] space-y-3">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-center gap-3 min-w-0">
            {/* Le VISAGE de l'agent, plus une icône générique (demande
                utilisateur). Ce bloc dit à qui l'on parle: le portrait que le
                client a choisi le dit, un pictogramme de robot ne dit rien, et
                surtout rien de personnel. L'icône reste en recours tant que la
                liste des personnages n'est pas chargée, ou si l'image manque. */}
            <div
              className="w-9 h-9 rounded-xl overflow-hidden flex items-center justify-center flex-shrink-0"
              style={{ background: 'rgba(255,255,255,0.05)' }}
            >
              {avatarUrl
                ? <img
                    src={avatarUrl}
                    alt=""
                    aria-hidden="true"
                    className="w-full h-full object-cover"
                    onError={e => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
                  />
                : <Bot size={17} className="text-portal-ink" aria-hidden="true" />}
            </div>
            <div className="min-w-0">
              <h2 className="text-[15px] font-semibold text-portal-ink tracking-tight truncate">
                {isFr ? 'Réceptionniste IA' : 'AI Receptionist'}
              </h2>
              <p className="text-[12px] text-portal-sec truncate">
                {businessName || (isFr ? 'Votre entreprise' : 'Your business')}
                {planLabel && <> · Plan {planLabel}</>}
                {isTrial && <span className="ml-1 text-amber-400">({isFr ? 'essai' : 'trial'})</span>}
              </p>
            </div>
          </div>

          <div className="flex items-center gap-2 flex-shrink-0">
            {phone && (
              <button
                type="button"
                onClick={copyPhone}
                aria-label={isFr ? `Copier le numéro ${phone}` : `Copy number ${phone}`}
                className={`${variant === 'panel' ? 'hidden' : 'hidden sm:flex'} items-center gap-2 h-9 pl-3 pr-2.5 rounded-xl border border-white/[0.08] bg-white/[0.03] hover:bg-white/[0.06] transition-colors active:scale-[0.97]`}
              >
                <span className="text-[12.5px] font-mono font-medium text-portal-ink tabular-nums">{phone}</span>
                {copied
                  ? <Check size={13} className="text-emerald-400" aria-hidden="true" />
                  : <Copy size={13} className="text-portal-sec" aria-hidden="true" />}
              </button>
            )}
            {/* L'APPEL EST LE BOUTON (demande utilisateur).
                Appuyer ouvrait une carte sous l'en-tête qui redisait « Parlez à
                votre agent comme un client au téléphone »: elle reposait la
                question à laquelle le clic venait de répondre, et elle poussait
                toute la conversation vers le bas. La pilule change d'étiquette
                et de couleur sur place, rien ne s'ouvre.
                Le micro n'est plus demandé ici: c'est ce bouton-ci qui lance
                l'appel, donc le SDK le demande lui-même à l'intérieur du geste,
                sans qu'une sonde ait à tenir un flux à sa place. */}
            <VapiLiveCall variant="pill" isFr={isFr} onError={handleCallError} onActive={setTestCall} onLevel={handleTestLevel} />
            {onClose && (
              <button
                type="button"
                onClick={onClose}
                aria-label={isFr ? 'Fermer le chat' : 'Close the chat'}
                className="w-9 h-9 grid place-items-center rounded-xl text-portal-sec transition-colors hover:bg-white/[0.06] hover:text-portal-ink active:scale-[0.97]"
              >
                <X size={16} aria-hidden="true" />
              </button>
            )}
          </div>
        </div>

        {/* Copyable number on phones, where it cannot sit on the header row. */}
        {phone && (
          <button
            type="button"
            onClick={copyPhone}
            aria-label={isFr ? `Copier le numéro ${phone}` : `Copy number ${phone}`}
            className={`${variant === 'panel' ? 'flex' : 'sm:hidden flex'} w-full items-center justify-between gap-2 h-9 px-3 rounded-xl border border-white/[0.08] bg-white/[0.03] active:scale-[0.99] transition-transform`}
          >
            <span className="text-[12.5px] font-mono font-medium text-portal-ink tabular-nums">{phone}</span>
            <span className="ml-auto flex items-center gap-2.5">
              {numberBadge}
              {copied
                ? <Check size={13} className="text-emerald-400" aria-hidden="true" />
                : <Copy size={13} className="text-portal-sec" aria-hidden="true" />}
            </span>
          </button>
        )}

        {/* Included-minutes gauge: the one figure that is specific to the
            receptionist and warns before an overage invoice. */}
        {/* L'échec de l'appel, en toutes lettres et sur toute la largeur.
            La raison rendue par Vapi arrive en différé et remplace le texte:
            voir `applyEndedReason`. */}
        {callError && (
          <div role="alert">
            <p className="text-[12px] leading-snug" style={{ color: '#F5A5A5' }}>{callError.message}</p>
            {callError.detail && (
              <details className="mt-1">
                <summary className="text-[12px] cursor-pointer text-portal-sec">
                  {isFr ? 'Détails techniques' : 'Technical details'}
                </summary>
                <p className="mt-1 text-[12px] break-all text-portal-ter">{callError.detail}</p>
              </details>
            )}
          </div>
        )}

        {/* La barre a disparu (demande utilisateur), les chiffres restent.
            À 0 / 2000 elle ne dessinait rien qu'un filet gris sur toute la
            largeur: une jauge qui ne bouge jamais n'informe pas, elle décore.
            La fraction et le pourcentage disent la même chose, exactement, et
            en une ligne. La couleur d'alerte migre sur le pourcentage, qui est
            le seul endroit où elle se remarque encore. */}
        {quota && quota.total > 0 && (() => {
          const pct = Math.round((quota.used / quota.total) * 100);
          return (
            <div className="flex justify-between text-[12px] text-portal-sec">
              <span>{isFr ? 'Minutes ce mois' : 'Minutes this month'}</span>
              <span
                className="tabular-nums"
                style={pct > 90 ? { color: '#EF4444' } : pct > 70 ? { color: '#F59E0B' } : undefined}
              >
                {quota.used} / {quota.total} min ({pct}%)
              </span>
            </div>
          );
        })()}
      </div>
      )}

      {/* L'appel test, en cours : le rond respire avec la voix de l'agent. */}
      <AnimatePresence initial={false}>
        {testCall && (
          <motion.div
            key="test-call-orb"
            className="flex flex-col items-center gap-3 pt-5 pb-2 border-b border-white/[0.06]"
            initial={reduceMotion ? false : { opacity: 0, height: 0 }}
            animate={{ opacity: 1, height: 'auto' }}
            exit={{ opacity: 0, height: 0 }}
            transition={{ duration: 0.3, ease: [0.16, 1, 0.3, 1] }}
          >
            <CallOrb size={140} level={testLevel} active />
            <p className="text-[12px] text-portal-sec">
              {isFr ? 'Appel test en cours · parlez-lui normalement' : 'Test call live · just talk to her'}
            </p>
          </motion.div>
        )}
      </AnimatePresence>

      {/* Messages */}
      <div ref={scrollRef} className="flex-1 overflow-y-auto px-4 py-4 space-y-3">
        {/* Des CARTES, plus des bulles (demande utilisateur).
         *
         * C'était le traitement iOS: rayon plein et une queue sur le dernier
         * message d'une suite. La queue est ce qui faisait « messagerie », et
         * elle jurait avec le reste du tableau de bord, qui n'est fait que de
         * cartes et de filets. Elle disparaît, le rayon reste franc, et le
         * message redevient un objet de la page.
         *
         * La hiérarchie s'inverse aussi: la réceptionniste parle sur un fond
         * SOMBRE, presque celui de la page, et ce que vous tapez ressort sur un
         * fond clair. C'est vous qui relisez ce que vous venez d'écrire; ses
         * réponses, elles, se lisent en continu et n'ont pas besoin de crier.
         *
         * Chaque carte prend la largeur de son texte, bornée à 82 %: une suite
         * de cartes toutes identiques se lit comme un tableau, pas comme une
         * conversation. */}
        {messages.map((m, i) => {
          const mine = m.role === 'user';
          const awaiting = !mine && !m.content && sending;
          return (
            /* La carte NAÎT du bouton (demande utilisateur).
             *
             * Elle entre en montant de quelques pixels et en s'ouvrant depuis
             * son coin bas: à droite pour vous, du côté du bouton d'envoi que
             * vous venez de toucher, à gauche pour elle, du côté où ses cartes
             * s'alignent. C'est la continuité spatiale, pas un effet: l'objet
             * apparaît là où le geste l'a produit.
             *
             * 200 ms et une courbe de sortie: en dessous on ne voit rien, au
             * dessus la conversation traîne. `transform` et `opacity`
             * seulement, jamais la géométrie. */
            <motion.div
              key={i}
              className={cn('flex', mine ? 'justify-end' : 'justify-start')}
              initial={reduceMotion ? false : { opacity: 0, y: 8, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              transition={{ duration: 0.2, ease: [0.16, 1, 0.3, 1] }}
              style={{ transformOrigin: mine ? 'bottom right' : 'bottom left' }}
            >
              <div
                className={cn(
                  /* `font-light` (300), demande utilisateur, et Outfit le
                     charge déjà (`index.html`). Sur SA réponse seulement: le
                     texte nu, long et lu en continu, respire à 300; ce que
                     VOUS avez écrit reste à 400, dans sa carte claire, parce
                     que c'est la relecture de vos propres mots. */
                  'max-w-[82%] text-[15px] leading-[1.38] whitespace-pre-wrap',
                  mine ? '' : 'font-light',
                  /* ELLE N'A PLUS DE CARTE (demande utilisateur).
                     Encadrer ses réponses revenait à encadrer la moitié de
                     l'écran: une conversation faite de deux colonnes de cartes
                     se lit comme un tableau. Son texte pose donc directement
                     sur le fond du panneau, et la carte redevient ce qu'elle
                     doit être, la marque de CE QUE VOUS avez écrit. Reste un
                     retrait d'un demi-pas à gauche, pour que le texte nu ne
                     colle pas au bord. */
                  mine ? 'px-4 py-2.5' : 'pl-0.5 pr-2 py-1',
                )}
                style={{
                  /* Le rayon de la carte de connexion (`rounded-[20px]`,
                     `pages/v2/auth/AuthShell.tsx`), au pixel près: c'est la
                     première carte que voit un client, elle donne la mesure. */
                  borderRadius: mine ? 20 : 0,
                  background: mine ? '#EDEDF2' : 'transparent',
                  color: mine ? '#141417' : '#E9E9EC',
                  border: 'none',
                }}
              >
                {/* Rien à charger: la carte est déjà là, elle respire le temps
                    que le premier mot arrive, puis le texte la remplit. */}
                {awaiting ? <ThinkingDots reduceMotion={reduceMotion} /> : m.content}
                {!mine && m.activity?.length ? (
                  <ActivityTrail items={m.activity} isFr={isFr} />
                ) : null}
              </div>
            </motion.div>
          );
        })}
        {transcribing && <TranscribingCard isFr={isFr} reduceMotion={reduceMotion} />}
      </div>

      {/* Confirmation before anything is written to the configuration. */}
      {pendingItems && (
        <div className="px-3 pb-1">
          <div className="flex items-center justify-between gap-2 rounded-xl border px-3 py-2.5"
               style={{ borderColor: 'rgba(255,255,255,0.12)', background: 'rgba(255,255,255,0.08)' }}>
            <span className="text-[12.5px] text-portal-ink">
              {isFr ? `${pendingItems.length} ligne${pendingItems.length > 1 ? 's' : ''} à ajouter` : `${pendingItems.length} line${pendingItems.length > 1 ? 's' : ''} to add`}
            </span>
            <div className="flex items-center gap-2 flex-shrink-0">
              <button
                type="button"
                onClick={() => {
                  setPendingItems(null);
                  setMessages(m => [...m, { role: 'assistant', content: isFr ? "D'accord, je n'ajoute rien." : 'Fine, nothing added.' }]);
                }}
                className="h-8 px-3 rounded-lg text-[12px] font-medium text-portal-sec transition-colors hover:bg-white/[0.06] hover:text-portal-ink active:scale-[0.97]"
              >
                {isFr ? 'Annuler' : 'Discard'}
              </button>
              <button
                type="button"
                onClick={() => {
                  onItemsExtracted?.(pendingItems);
                  const n = pendingItems.length;
                  setPendingItems(null);
                  setMessages(m => [...m, { role: 'assistant', content: isFr
                    ? `${n} ligne${n > 1 ? 's ajoutées' : ' ajoutée'}. Vérifiez-les dans Base de connaissances, elles sont modifiables.`
                    : `${n} line${n > 1 ? 's added' : ' added'}. Check them under Knowledge base, they stay editable.` }]);
                }}
                className="h-8 px-3 rounded-lg text-[12px] font-semibold transition-colors active:scale-[0.97]"
                style={{ background: '#F5F5F7', color: '#0B0B0D' }}
              >
                {isFr ? 'Ajouter' : 'Add'}
              </button>
            </div>
          </div>
        </div>
      )}

      {voiceOpen && (
        <div className="p-3">
          <div
            className="rounded-3xl border p-3"
            style={{ background: 'rgba(255,255,255,0.03)', borderColor: 'rgba(255,255,255,0.07)' }}
          >
            <div className="flex items-center justify-between pb-2">
              <span className="text-[12px] font-medium text-portal-sec">
                {isFr ? 'Configuration \u00e0 la voix' : 'Voice setup'}
              </span>
              <button
                type="button"
                onClick={() => setVoiceOpen(false)}
                aria-label={isFr ? 'Fermer' : 'Close'}
                className="h-8 w-8 rounded-full grid place-items-center text-portal-sec transition-colors hover:bg-white/[0.06] hover:text-portal-ink active:scale-[0.97]"
              >
                <X size={16} />
              </button>
            </div>
            <VapiLiveCall
              isFr={isFr}
              endpoint={`/my-dashboard/assistant/voice-config?mode=${mode === 'onboarding' ? 'onboarding' : 'config'}`}
              onSetupUpdate={({ configChanged, completed }) => {
                if (configChanged) onConfigChanged?.();
                if (completed) onCompleted?.();
              }}
              autoStart
              onEnded={() => {
                setVoiceOpen(false);
                // Settings may have changed during the spoken session; let the
                // page reload them rather than showing a stale summary.
                onConfigChanged?.();
              }}
            />
          </div>
        </div>
      )}

      {/* Input box (redesigned) */}
      <div className={cn('p-3', voiceOpen && 'hidden')}>
        {/* LA NOTE, GLISSÉE DERRIÈRE LA ZONE DE SAISIE (demande utilisateur).
         *
         * Elle vivait en haut du panneau, à l'autre bout de la page: elle
         * décrivait ce qu'on peut taper, à l'endroit où l'on ne tape pas. Elle
         * est maintenant une seconde carte, du même rayon, posée DERRIÈRE
         * celle-ci et dépassant par le haut. La pile dit ce que la note dit:
         * « voilà ce que tu peux écrire là-dessous ».
         *
         * Deux conditions pour que la pile se lise, et une seule les tient:
         * la carte de saisie doit être OPAQUE (`#111` est exactement ce que
         * `rgba(255,255,255,0.03)` donnait sur le fond du panneau, donc rien
         * ne change à l'oeil), et elle doit passer au-dessus.
         *
         * En partant, la note glisse VERS LE BAS et disparaît sous la carte de
         * saisie: c'est la même géométrie jouée à l'envers, et le geste dit où
         * la note s'en va. 220 ms, `transform` et `opacity` seulement. */}
        <AnimatePresence initial={false}>
          {showIntro && !lockMode && (
            <motion.div
              key="chat-intro"
              initial={reduceMotion ? false : { opacity: 0, y: 14 }}
              animate={{ opacity: 1, y: 0 }}
              exit={reduceMotion ? { opacity: 0 } : { opacity: 0, y: 26 }}
              transition={{ duration: 0.22, ease: [0.16, 1, 0.3, 1] }}
              className="relative z-0 -mb-6 flex items-start gap-3 rounded-3xl border px-3.5 pt-3 pb-9"
              style={{ background: 'rgba(255,255,255,0.02)', borderColor: 'rgba(255,255,255,0.07)' }}
            >
              <Lightbulb size={15} className="mt-0.5 flex-shrink-0" style={{ color: '#F5F5F7' }} aria-hidden="true" />
              <p className="flex-1 text-[12.5px] leading-relaxed text-portal-sec">
                {isFr
                  ? 'Dites ce que vous voulez changer et je le fais : horaires, services, tarifs, façon de répondre. Pour entendre le résultat, passez sur Test d’appel ou lancez un appel test live.'
                  : 'Tell me what you want to change and I do it: hours, services, prices, how it answers. To hear the result, switch to Call test or start a live test call.'}
              </p>
              <button
                type="button"
                onClick={dismissIntro}
                aria-label={isFr ? 'Masquer cette explication' : 'Dismiss this note'}
                className="flex-shrink-0 rounded-lg p-2.5 -m-1.5 text-portal-sec transition-colors hover:bg-white/[0.06] hover:text-portal-ink active:scale-[0.97]"
              >
                <X size={13} />
              </button>
            </motion.div>
          )}
        </AnimatePresence>
        <div
          /* Le fond est celui des rangées du hub (« Identité de l'agent »),
             pas une valeur à lui: la zone de saisie est une carte posée sur la
             page comme les autres, et un gris propre en faisait un troisième
             niveau de profondeur qui ne correspondait à rien.
             OPAQUE depuis qu'une note se glisse derrière: à 3 % de blanc, elle
             se serait vue au travers, et la pile aurait ressemblé à un défaut
             d'affichage. `#111` est la valeur exacte que ce 3 % donnait sur le
             fond du panneau. */
          className={cn('relative z-10 rounded-3xl border p-2 transition-colors')}
          style={{
            background: '#111111',
            borderColor: listening ? 'rgba(239,68,68,0.6)' : 'rgba(255,255,255,0.07)',
          }}
        >
          {listening ? (
            <VoiceViz isFr={isFr} analyser={analyser} preview={livePreview} />
          ) : (
            <textarea
              ref={taRef}
              value={input}
              onChange={e => {
                setInput(e.target.value);
                e.target.style.height = 'auto';
                e.target.style.height = `${Math.min(e.target.scrollHeight, 120)}px`;
              }}
              onKeyDown={e => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); send(input); } }}
              rows={1}
              placeholder={
                mode === 'receptionist'
                  ? (isFr ? 'Parlez comme un appelant…' : 'Speak as a caller…')
                  : mode === 'onboarding'
                    ? (isFr ? 'Répondez pour avancer la config…' : 'Answer to move setup forward…')
                    : (isFr ? 'Écrivez ou parlez…' : 'Type or speak…')
              }
              className="flex w-full resize-none bg-transparent px-3 py-2 text-[14px] text-gray-100 placeholder:text-gray-500 focus:outline-none min-h-[40px]"
            />
          )}

          {/* Actions row.
              Layout follows the pattern every phone user already knows from
              their assistant app: attachments on the left, one primary button
              on the right whose meaning follows what you have typed. Empty
              field means voice, text means send. Nothing else moves. */}
          <div className="flex items-center justify-between gap-2 pt-1">
            <div className="flex items-center gap-1">
              {/* Hand over a price list you already have, instead of retyping
                  thirty rows. */}
              {!listening && (
                <>
                  <input
                    ref={fileRef}
                    type="file"
                    accept="image/*"
                    className="hidden"
                    onChange={e => {
                      const f = e.target.files?.[0];
                      if (f) void handleFile(f);
                    }}
                  />
                  <button
                    type="button"
                    onClick={() => fileRef.current?.click()}
                    disabled={extracting}
                    aria-label={isFr ? 'Envoyer une photo de vos tarifs' : 'Send a photo of your prices'}
                    className="h-9 w-9 rounded-full grid place-items-center text-portal-sec transition-colors hover:bg-white/[0.06] hover:text-portal-ink disabled:opacity-40 active:scale-[0.97]"
                  >
                    {extracting ? <Loader2 size={16} /> : <Plus size={18} />}
                  </button>
                </>
              )}

              {/* Discard the take rather than transcribing it. */}
              {listening && (
                <button
                  type="button"
                  onClick={cancelRecording}
                  aria-label={isFr ? 'Annuler l\u2019enregistrement' : 'Discard recording'}
                  className="h-9 w-9 rounded-full grid place-items-center transition-colors text-portal-sec hover:text-portal-ink hover:bg-white/[0.06] active:scale-[0.97]"
                >
                  <X size={16} />
                </button>
              )}
            </div>

            <div className="flex items-center gap-2 flex-shrink-0">
              {/* Dictate into the field. Distinct from the voice button beside
                  it: this one produces text you can still edit, that one opens
                  a spoken conversation. */}
              {!listening && micSupported && (
                <button
                  type="button"
                  onClick={() => void startRecording()}
                  aria-label={isFr ? 'Dicter' : 'Dictate'}
                  className="h-9 w-9 rounded-full grid place-items-center text-portal-sec transition-colors hover:bg-white/[0.06] hover:text-portal-ink active:scale-[0.97]"
                >
                  <Mic size={17} />
                </button>
              )}

              {/* Arr\u00eater la prise et la transcrire.
                  Un MICRO, pas un carr\u00e9 (demande utilisateur): pendant qu'on
                  parle, le bouton doit dire ce qui se passe, et ce qui se passe
                  c'est qu'on enregistre. Le halo qui bat en est la preuve
                  vivante; le carr\u00e9, lui, ne parlait que de l'arr\u00eat. */}
              {listening && (
                <button
                  type="button"
                  onClick={() => stopRecording()}
                  aria-label={isFr ? 'Arr\u00eater et transcrire' : 'Stop and transcribe'}
                  className="relative h-9 w-9 rounded-full grid place-items-center text-portal-ink transition-colors hover:bg-white/[0.06] active:scale-[0.97]"
                >
                  {!reduceMotion && (
                    <motion.span
                      aria-hidden="true"
                      className="absolute inset-0 rounded-full"
                      style={{ border: '1px solid rgba(239,68,68,0.55)' }}
                      animate={{ scale: [1, 1.35], opacity: [0.65, 0] }}
                      transition={{ duration: 1.4, repeat: Infinity, ease: 'easeOut' }}
                    />
                  )}
                  <Mic size={16} className="relative" style={{ color: '#F87171' }} />
                </button>
              )}

              {/*
                The primary button. One control, three meanings, decided by what
                is in the field:
                  empty      -> open a spoken conversation with the assistant
                  typed      -> send it
                  recording  -> send the take
                It stays in the same place and keeps the same shape through all
                three, so the eye never has to re-find it. Only the icon crosses
                over, and only the fill colour changes.
              */}
              <button
                type="button"
                onClick={() => {
                  if (listening) { stopRecording(); return; }
                  if (hasContent) { void send(input); return; }
                  void startVoiceSession();
                }}
                disabled={sending || transcribing}
                aria-label={
                  listening
                    ? (isFr ? 'Envoyer' : 'Send')
                    : hasContent
                      ? (isFr ? 'Envoyer' : 'Send')
                      : (isFr ? 'Parler \u00e0 l\u2019assistant' : 'Talk to the assistant')
                }
                className="relative h-9 w-9 rounded-full grid place-items-center flex-shrink-0 transition-colors active:scale-[0.97] disabled:opacity-40"
                style={{
                  background: hasContent || listening ? activeColor : 'rgba(255,255,255,0.06)',
                  color: hasContent || listening ? '#fff' : activeColor,
                }}
              >
                {/* Crossfade the icon rather than swapping it: a hard swap on
                    every keystroke of the first character reads as a glitch.
                    Transitions, not keyframes, so typing fast retargets the
                    animation mid-flight instead of restarting it. */}
                <span
                  className="absolute inset-0 grid place-items-center transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{
                    opacity: hasContent || listening ? 1 : 0,
                    transform: hasContent || listening ? 'scale(1)' : 'scale(0.7)',
                  }}
                >
                  {/* Plus de rouet ici: la réponse s'écrit dans le fil, il n'y
                      a donc plus d'attente à annoncer sur le bouton. */}
                  <ArrowUp size={17} />
                </span>
                <span
                  className="absolute inset-0 grid place-items-center transition-[opacity,transform] duration-150 ease-[cubic-bezier(0.16,1,0.3,1)]"
                  style={{
                    opacity: hasContent || listening ? 0 : 1,
                    transform: hasContent || listening ? 'scale(0.7)' : 'scale(1)',
                  }}
                >
                  <AudioLines size={17} />
                </span>
              </button>
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
