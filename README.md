# Qwillio

Une réceptionniste IA pour les commerces et cabinets de Belgique et de France.
Elle décroche le téléphone 24 h sur 24, répond aux questions, prend les
rendez-vous dans l'agenda, note les demandes de rappel et prévient le gérant.
Le même cerveau répond aussi par écrit : chat du site, lien de chat et SMS.

La carte complète du projet (produit, forfaits, architecture, où se trouve
quoi) est dans **[docs/PROJET.md](docs/PROJET.md)**. C'est la page à ouvrir
pour s'y retrouver, que l'on soit le propriétaire ou un assistant.

## En une minute

| Question | Réponse |
| --- | --- |
| Le site | [qwillio.com](https://qwillio.com) (Vercel, dossier `frontend/`) |
| L'API | `qwillio-eu` sur Render, à Francfort (dossier `backend/`) |
| La base | Neon Postgres, à Francfort, via Prisma |
| La voix | `qwillio-voice-core` (dépôt séparé, LiveKit), branché par `/api/voice-core/*` |
| Les numéros | Mobiles belges Twilio, achetés d'avance (`npm run phone:stock`) |
| Les paiements | Stripe (forfaits dans `backend/src/config/plans.ts`) |
| Le design | « Papier & Signal », règles dans [DA/v2-direction.md](DA/v2-direction.md) |
| Ce que le propriétaire doit faire | [docs/A-FAIRE-PROPRIETAIRE.md](docs/A-FAIRE-PROPRIETAIRE.md) |

## Les dossiers

| Dossier | À quoi il sert |
| --- | --- |
| [frontend/](frontend/) | Le site public, l'espace client, l'admin (React, Vite, Tailwind) |
| [backend/](backend/) | L'API, les tâches planifiées, la base (Node, Express, Prisma) |
| [docs/](docs/README.md) | Guides de travail, runbooks, plans de vente |
| [DA/](DA/README.md) | Logo, couleurs, règles de la marque |
| [contenus-a-publier/](contenus-a-publier/README.md) | Médias et textes pour les réseaux |
| [presentations/](presentations/README.md), [emails/](emails/README.md), [sms/](sms/README.md) | Documents et messages commerciaux |
| [contrats/](contrats/README.md) | Contrats partenaires |
| [discord-bot/](discord-bot/), [remotion-ads/](remotion-ads/), [scripts/](scripts/README.md) | Outils annexes |

## Lancer en local

```bash
cd backend && npm install && npm run dev     # API sur :3000
cd frontend && npm install && npm run dev    # site sur :5173
```

Tests : `npx vitest run` dans chacun des deux dossiers. Les secrets ne vivent
jamais dans le dépôt : `.env.example` liste les variables, les valeurs sont sur
Render et Vercel.

## Pour les assistants

Les règles de travail (design, tokens, pièges déjà payés) sont dans
[CLAUDE.md](CLAUDE.md). Les références produit sont dans [PRODUCT.md](PRODUCT.md)
et [DESIGN.md](DESIGN.md). Les anciens audits sont dans
[docs/archives/](docs/archives/README.md).
