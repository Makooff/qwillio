# Qwillio, la carte du projet

Mise à jour le 21/12/2026. Une page pour savoir ce que fait le produit, ce que
chaque forfait contient, et où vit chaque morceau dans le code.

## 1. Le produit, côté client

Un commerce (dentiste, coiffeur, garage, kiné…) renvoie son téléphone vers un
numéro Qwillio. La réceptionniste IA :

- **décroche** en français, néerlandais ou anglais, à toute heure ;
- **répond** depuis la fiche du métier (horaires, tarifs, FAQ, fermetures) et dit
  « je ne sais pas » plutôt que d'inventer ;
- **réserve, déplace et annule** dans l'agenda Google, sans double réservation ;
- **transfère** les urgences au gérant, ou tout de suite selon l'heure ;
- **note** les demandes de rappel (lead) et prévient le gérant (courriel, SMS, cloche) ;
- **envoie** confirmation, rappel la veille, relance après une absence.

Par écrit, le même moteur répond sur le **chat du site** (bulle ou lien
`/chat/<clé>`) et par **SMS** sur la ligne mobile. La **page de réservation**
`/reserver/<clé>` laisse prendre un créneau sans appeler.

Le gérant pilote tout depuis le **portail** (`/dashboard`) : appels avec
transcription et enregistrement, rendez-vous en calendrier, leads,
conversations écrites, réglages de la réceptionniste, équipe, facturation.

## 2. Ce que contient chaque forfait

Une seule source qui AUTORISE : `backend/src/config/plan-features.ts`
(`PLAN_CAPABILITIES`). Le front en a un miroir d'affichage
(`frontend/src/lib/planCapabilities.ts`), la page tarifs est
`frontend/src/pages/v2/Pricing.tsx`. Les trois doivent dire la même chose.

| | Solo | Starter | Pro | Enterprise |
| --- | :---: | :---: | :---: | :---: |
| Réceptionniste 24/7, agenda, transfert, anti-spam | ✓ | ✓ | ✓ | ✓ |
| SMS de confirmation, rappel la veille, relance absence | ✓ | ✓ | ✓ | ✓ |
| Page de réservation en ligne, récap des présences | ✓ | ✓ | ✓ | ✓ |
| Capture de leads | | ✓ | ✓ | ✓ |
| Chat écrit (site, lien, SMS) | | ✓ | ✓ | ✓ |
| Chat boosté (photos, dictée, propositions) | | | ✓ | ✓ |
| Rappel de retour, créneau libéré, relance après appel | | | ✓ | ✓ |
| Bilan du mois, analytiques avancées, CRM | | | ✓ | ✓ |
| Multi-sites, API, webhooks, SLA, responsable dédié | | | | ✓ |

Minutes et prix : `backend/src/config/plans.ts` (Solo 500 min, Starter 1 400,
Pro 3 500, Enterprise 8 000). Le prix à la minute baisse à chaque palier.

## 3. L'architecture

```
appelant → numéro Twilio (mobile belge) → trunk SIP → LiveKit
         → worker qwillio-voice-core (dépôt séparé, Francfort)
         → pont HTTP /api/voice-core/* (ce dépôt) → Postgres Neon
visiteur du site → /api/chat-widget/* → moteur écrit (chat-engine) → OpenAI
SMS entrant → webhook Twilio → sms-auto-reply → même moteur écrit
```

- Le worker vocal n'écrit jamais en base : il passe par le pont.
- Le moteur écrit (`services/chat/chat-engine.service.ts`) réutilise le prompt
  de la voix et la même base de connaissances.
- Les tâches planifiées (rappels, relances, bilans) sont dans
  `backend/src/services/sms-automation/` et `monthly-report.service.ts`.

## 4. Où trouver quoi

| Je cherche | Fichier |
| --- | --- |
| Pages du portail | `frontend/src/pages/client/` (coque : `components/layout/DashboardShell.tsx`) |
| Site public | `frontend/src/pages/v2/` (coque : `components/v2/PublicShell`) |
| Chat public et aperçu | `frontend/src/components/chat/ChatBotView.tsx`, `pages/v2/ChatPage.tsx` |
| Textes du portail (fr/nl/en) | `frontend/src/locales/portal/` |
| Couleurs du portail | `frontend/tailwind.config.js` (`portal.*` : fond, encre, deux gris) |
| Routes de l'API | `backend/src/routes/` |
| Profil d'appel lu par la voix | `backend/src/services/voice/realtime-context.service.ts` |
| Forfaits et droits | `backend/src/config/plan-features.ts`, `plans.ts` |
| Schéma de base | `backend/prisma/schema.prisma` |

## 5. Les couleurs (portail et chat)

Quatre gris, pas un de plus : fond `#0B0B0D`, surfaces en blanc translucide
(`bg-white/[0.04]` à `[0.08]`), texte `#F5F5F7`, secondaire `#A1A1A8`,
tertiaire `#8E8E93`. Pas de mauve en contour ni en fond. Outfit partout.

## 6. Ce qui dépend du propriétaire

Liste à jour : [A-FAIRE-PROPRIETAIRE.md](A-FAIRE-PROPRIETAIRE.md). Les points
qui bloquent aujourd'hui : crédit et clé OpenAI sur Render (le chat et les
résumés d'appel répondent en repli sans eux), agenda Google reconnecté, app
Google publiée en Production.

## 7. Les règles de travail

[CLAUDE.md](../CLAUDE.md) porte les pièges déjà payés. Les deux qui reviennent
le plus : une seule source par règle, et refuser plutôt qu'inventer.
