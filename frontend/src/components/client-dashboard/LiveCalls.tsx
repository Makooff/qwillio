import { useEffect, useRef, useState } from 'react';
import { usePortalT } from '../../locales/portal';
import { fetchLive } from '../../services/liveData';

/**
 * L'appel pendant qu'il a lieu.
 *
 * La fiche existait déjà : `POST /api/voice-core/calls/start` écrit un
 * `ClientCall` en `in-progress` au décroché, et la liste ne filtre pas sur le
 * statut. Mais la page se charge UNE fois et ne se rafraîchit jamais, et la
 * fiche est vide tant que l'appel dure. Résultat : le gérant apprenait qu'un
 * appel avait eu lieu une fois qu'il était fini — c'est-à-dire au moment où il
 * ne peut plus rien en faire.
 *
 * DEUX SECONDES, ET C'EST UN CHOIX. Plus lent, l'affichage traîne derrière la
 * conversation et le mot « direct » devient un mensonge. Plus rapide, on paie
 * une requête par onglet ouvert pour un gain que l'œil ne voit pas — une
 * réplique dure plus de deux secondes.
 *
 * ET RIEN DU TOUT QUAND L'ONGLET EST CACHÉ. Un tableau de bord reste ouvert
 * toute la journée dans un onglet que personne ne regarde : sonder dans le
 * vide, c'est une requête toutes les deux secondes, par client, pour afficher
 * une page invisible.
 */

interface Ligne {
  role: 'user' | 'assistant';
  text: string;
  at: number;
}

interface AppelEnCours {
  id: string;
  callerNumber: string | null;
  startedAt: string;
  lines: Ligne[];
}

const CADENCE_MS = 2000;

const CHAINES = {
  fr: {
    enCours: 'En cours',
    numeroMasque: 'Numéro masqué',
    debut: 'La conversation commence…',
    appelant: 'Appelant',
    ia: 'IA',
    /* A8: la panne ne fait plus disparaître l'appel — elle le marque comme
       périmé, horodaté, pour que « en cours » reste honnête. */
    connexionPerdue: 'Connexion directe perdue',
    donneesDe: (heure: string) => `données de ${heure}`,
  },
  en: {
    enCours: 'Live',
    numeroMasque: 'Hidden number',
    debut: 'The conversation is starting…',
    appelant: 'Caller',
    ia: 'AI',
    connexionPerdue: 'Live connection lost',
    donneesDe: (heure: string) => `data from ${heure}`,
  },
  nl: {
    enCours: 'Bezig',
    numeroMasque: 'Verborgen nummer',
    debut: 'Het gesprek begint…',
    appelant: 'Beller',
    ia: 'AI',
    connexionPerdue: 'Live verbinding verbroken',
    donneesDe: (heure: string) => `gegevens van ${heure}`,
  },
} as const;

const HEURE_LOCALE = { fr: 'fr-BE', nl: 'nl-BE', en: 'en-GB' } as const;

function formatHeure(t: number, locale: string): string {
  return new Date(t).toLocaleTimeString(locale, { hour: '2-digit', minute: '2-digit' });
}

/** La durée qui tourne, remise à jour par le sondage lui-même. */
function duree(depuis: string): string {
  const s = Math.max(0, Math.floor((Date.now() - new Date(depuis).getTime()) / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/* Sans `lang`, la langue du portail. */
export default function LiveCalls({ lang: forced }: { lang?: 'fr' | 'nl' | 'en' }) {
  const portalLang = usePortalT().lang;
  const lang = forced ?? portalLang;
  const t = CHAINES[lang];
  const [appels, setAppels] = useState<AppelEnCours[]>([]);
  /* A8: le dernier état connu survit à une panne. `enErreur` seul dirait
     « ça ne marche pas » mais rendrait quand même la liste vide — c'est-à-dire
     exactement le mensonge qu'on corrige. */
  const [enErreur, setEnErreur] = useState(false);
  const [derniereReussite, setDerniereReussite] = useState<number | null>(null);
  const bas = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let vivant = true;

    const sonder = async () => {
      if (document.hidden) return;
      try {
        const r = await fetchLive<{ data?: AppelEnCours[] }>(
          '/my-dashboard/calls/live', { force: true },
        );
        if (vivant) {
          setAppels(r.data || []);
          setEnErreur(false);
          setDerniereReussite(Date.now());
        }
      } catch {
        /* A8: l'échec ne vide PLUS la liste. On le note, on garde le dernier
           état connu, et la prochaine tentative est dans deux secondes — la
           reprise efface l'indicateur d'elle-même. Le direct n'est jamais
           load-bearing, mais il ne ment plus. */
        if (vivant) setEnErreur(true);
      }
    };

    sonder();
    const t = window.setInterval(sonder, CADENCE_MS);
    /* Revenir sur l'onglet rafraîchit tout de suite, sans attendre le tic
       suivant : sinon on retrouve un transcript figé sur ce qui se disait au
       moment où on est parti. */
    document.addEventListener('visibilitychange', sonder);
    return () => {
      vivant = false;
      window.clearInterval(t);
      document.removeEventListener('visibilitychange', sonder);
    };
  }, []);

  /* On suit le bas du transcript, parce qu'on lit ce qui se dit MAINTENANT —
     et le remonter soi-même pendant que l'appel continue est une bagarre
     perdue d'avance. */
  useEffect(() => { bas.current?.scrollIntoView({ block: 'nearest' }); }, [appels]);

  /* A8: vraie absence = dernier sondage réussi ET liste vide. Une erreur
     avant le premier succès n'a rien à montrer (aucun état connu); une erreur
     après des données connues garde les données et l'indicateur. */
  if (appels.length === 0 && !enErreur) return null;
  if (appels.length === 0 && enErreur && derniereReussite === null) return null;

  return (
    <section className="mb-6 space-y-3" aria-live="polite">
      {enErreur && derniereReussite !== null && (
        <p className="text-[12px] text-amber-400/90" role="status">
          {t.connexionPerdue}: {t.donneesDe(formatHeure(derniereReussite, HEURE_LOCALE[lang]))}
        </p>
      )}
      {appels.map(appel => (
        <div
          key={appel.id}
          className="rounded-2xl border border-portal-line-strong bg-portal-field p-5"
        >
          <div className="flex items-center gap-3 mb-3">
            <span className="relative flex h-2.5 w-2.5" aria-hidden>
              <span className="absolute inline-flex h-full w-full animate-ping rounded-full bg-white opacity-40" />
              <span className="relative inline-flex h-2.5 w-2.5 rounded-full bg-white" />
            </span>
            <span className="text-[13px] font-semibold text-portal-ink">{t.enCours}</span>
            <span className="text-[13px] text-portal-sec tabular-nums">
              {appel.callerNumber || t.numeroMasque}
            </span>
            <span className="ml-auto text-[12px] text-portal-ter tabular-nums">
              {duree(appel.startedAt)}
            </span>
          </div>

          {appel.lines.length === 0 ? (
            /* Entre le décroché et la première réplique il s'écoule une
               seconde ou deux. Dire « ça commence » vaut mieux qu'un cadre
               vide qu'on prend pour une panne. */
            <p className="text-[12px] text-portal-ter italic">{t.debut}</p>
          ) : (
            <div className="max-h-56 overflow-y-auto space-y-1.5 pr-1">
              {appel.lines.map((l, i) => (
                <p key={i} className="text-[12px] leading-relaxed">
                  <span className={l.role === 'user' ? 'text-portal-ter' : 'text-portal-ink'}>
                    {l.role === 'user' ? t.appelant : t.ia}
                  </span>
                  <span className="text-portal-sec"> — {l.text}</span>
                </p>
              ))}
              <div ref={bas} />
            </div>
          )}
        </div>
      ))}
    </section>
  );
}
