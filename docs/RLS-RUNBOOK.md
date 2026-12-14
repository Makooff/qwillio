# RLS Postgres : défense en profondeur de l'isolation entre clients

État au 05/12/2026 : **politiques posées, application ÉTEINTE** (`TENANT_RLS` absent vaut `off`).
La production se comporte exactement comme avant tant que le propriétaire ne fait pas les
gestes de la section « Activer ».

L'isolation reste d'abord **applicative** : chaque requête du portail porte son
`clientId` dans le WHERE, et `backend/src/__tests__/tenant-scope.test.ts` le vérifie sur
le source. La RLS est le filet sous ce filet : le jour où une route oublie son
`clientId`, Postgres ne rend que les lignes du client connecté.

## 1. Inventaire

### 1.1 Tables de locataire (colonne `client_id`)

Source : `backend/prisma/schema.prisma`, tout modèle portant un champ `clientId`
(`@map("client_id")`, `@db.Uuid`). `backend/src/__tests__/tenant-rls-policies.test.ts`
relit le schéma et échoue si l'une d'elles n'a pas sa politique dans une migration.

| Table | Modèle | Note |
|---|---|---|
| `payments` | `Payment` | `client_id` nullable : une ligne sans client n'est visible qu'en contexte système |
| `sms_logs` | `SmsLog` | nullable |
| `client_calls` | `ClientCall` | |
| `spam_numbers` | `SpamNumber` | |
| `client_bookings` | `ClientBooking` | |
| `client_analytics_daily` | `ClientAnalyticsDaily` | |
| `call_transfers` | `CallTransfer` | |
| `contract_acceptances` | `ContractAcceptance` | nullable |
| `contacts` | `Contact` | |
| `deals` | `Deal` | |
| `activities` | `Activity` | |
| `crm_integrations` | `CrmIntegration` | |
| `sync_logs` | `SyncLog` | |
| `sync_conflicts` | `SyncConflict` | |
| `agent_subscriptions` | `AgentSubscription` | |
| `agent_marketing_configs` | `AgentMarketingConfig` | |
| `agent_marketing_activities` | `AgentMarketingActivity` | |
| `agent_reputation_configs` | `AgentReputationConfig` | |
| `agent_reputation_activities` | `AgentReputationActivity` | |
| `agent_scheduling_configs` | `AgentSchedulingConfig` | |
| `agent_scheduling_activities` | `AgentSchedulingActivity` | |
| `agent_support_configs` | `AgentSupportConfig` | |
| `agent_support_activities` | `AgentSupportActivity` | |
| `agent_crm_configs` | `AgentCrmConfig` | |
| `agent_crm_activities` | `AgentCrmActivity` | |
| `agent_document_configs` | `AgentDocumentConfig` | |
| `agent_document_activities` | `AgentDocumentActivity` | |
| `agent_local_seo_configs` | `AgentLocalSeoConfig` | |
| `agent_local_seo_activities` | `AgentLocalSeoActivity` | |
| `agent_lead_gen_configs` | `AgentLeadGenConfig` | |
| `agent_lead_gen_activities` | `AgentLeadGenActivity` | |
| `agent_analytics_configs` | `AgentAnalyticsConfig` | |
| `agent_analytics_activities` | `AgentAnalyticsActivity` | |
| `agent_email_configs` | `AgentEmailConfig` | |
| `agent_inventory` | `AgentInventory` | |
| `agent_accounting` | `AgentAccounting` | |
| `agent_expenses` | `AgentExpense` | |
| `agent_income` | `AgentIncome` | |
| `agent_financial_reports` | `AgentFinancialReport` | |
| `agent_invoices` | `AgentInvoice` | |
| `agent_inventory_logs` | `AgentInventoryLog` | |
| `agent_reorder_requests` | `AgentReorderRequest` | |
| `agent_emails` | `AgentEmail` | |
| `agency_clients` | `AgencyClient` | lu par l'agence (portée utilisateur) : contexte système |
| `client_phone_numbers` | `ClientPhoneNumber` | |
| `phone_number_stock` | `PhoneNumberStock` | nullable : le stock libre n'appartient à personne, géré en contexte système |
| `referrals` | `Referral` | |
| `affiliate_commissions` | `AffiliateCommission` | |
| `caller_memories` | `CallerMemory` | |
| `knowledge_gaps` | `KnowledgeGap` | |
| `business_knowledge` | `BusinessKnowledge` | |
| `greeting_audio` | `GreetingAudio` | |
| `attendance_recaps` | `AttendanceRecap` | récapitulatif du soir, écrit en contexte système (cron) |
| `automation_sends` | `AutomationSend` | SMS automatiques (rappel de retour, créneau libéré, relance), cron et annulation |

**Hors périmètre de cette première passe**, et pourquoi :
- `clients` (la racine, clé `id`) et `users` (portée utilisateur) : ce sont les tables
  que l'authentification lit AVANT de connaître le client, et que plusieurs routes du
  portail lisent légitimement en travers (détection de numéro déjà routé, parrainage).
  Les couvrir est la phase 2, après une première activation propre.
- Les tables sans locataire (`prospects`, `calls`, `webhook_logs`, `niche_insights`,
  `admin_config`…) : globales par nature, réservées à l'admin.

### 1.2 Chemins qui lisent en travers des locataires

Tous passent en **contexte système** (`app.rls_bypass = on`), qui est le contexte par
défaut de toute requête et de tout code hors requête HTTP. Seul `clientMiddleware`
resserre la portée.

| Chemin | Où | Pourquoi il traverse |
|---|---|---|
| Authentification | `/api/auth/*`, `authMiddleware`, `clientMiddleware` (avant le resserrement) | retrouve l'utilisateur et son client |
| Tâches planifiées | `src/jobs/*`, `setInterval` de `server.ts`, `voice-completion-inbox`, `demo-quota` | parcourent tous les clients |
| Webhooks | `/api/webhooks/*` (Stripe, Twilio, Resend, Vapi) | le client se déduit du contenu |
| Pont voix | `/api/voice-core/*` | le worker retrouve le client par le numéro appelé |
| Administration | `/api/admin*`, `/api/admin-analytics`, `/api/prospecting`, `/api/closer`, `/api/autofix`, `/api/learning`, `/api/ai*` | vue de toute la flotte |
| Agence, affiliation | `/api/agency`, `/api/affiliate` | portée utilisateur, plusieurs clients |
| Public, essai, inscription | `/api/public`, `/api/trial`, `/api/onboarding`, `/api/v1`, `/api/client-portal` | pas de session client |
| Scripts | `src/scripts/*`, `prisma/*.ts` | hors HTTP |

**Routes resserrées** (portée d'un seul client quand `TENANT_RLS=enforce`) : tout ce qui
passe par `clientMiddleware`, soit `/api/my-dashboard`, `/api/crm`, `/api/agent`,
`/api/client`.

**Lectures en travers DANS une route resserrée** (à envelopper dans `runAsSystem`) :
- `client-dashboard.controller.ts`, ajout d'un numéro : la détection « numéro déjà routé
  chez un autre client » lit `client_phone_numbers` de tous les clients. Enveloppée.
- Tout service appelé depuis ces routes qui lirait une table de locataire pour un AUTRE
  client (stock de numéros, parrainage) : à relever pendant la recette en staging
  (section 4), parce que la RLS ne lève pas d'erreur, elle rend moins de lignes.

## 2. Ce qui est posé, et pourquoi c'est inerte

- **Migration** `backend/prisma/migrations/20261205000000_tenant_rls_policies` : une
  politique `tenant_isolation` (`FOR ALL`, `USING` et `WITH CHECK` identiques) sur chaque
  table du §1.1, puis `ENABLE ROW LEVEL SECURITY`. Jamais `FORCE`.

  ```sql
  current_user <> 'qwillio_app'
  OR current_setting('app.rls_bypass', true) = 'on'
  OR client_id = NULLIF(current_setting('app.client_id', true), '')::uuid
  ```

  Trois verrous empilés : le propriétaire des tables ignore la RLS sans `FORCE` ; tout
  rôle autre que `qwillio_app` passe par le premier terme ; `qwillio_app` n'existe pas
  encore. `NULLIF` parce qu'après un `SET LOCAL`, la même connexion rend `''` et non
  `NULL`, et `''::uuid` lèverait. La migration saute (avec un `NOTICE`) une table absente,
  sans `client_id` ou appartenant à un autre rôle, au lieu de bloquer le déploiement.
  Elle prend un verrou bref sur chaque table pendant le `preDeployCommand`.
- **`backend/src/config/tenant-rls.ts`** : `TENANT_RLS` (`enforce` exact, sinon `off`),
  la portée asynchrone (`runAsSystem`, `runWithTenant`, `narrowToTenant`) et le
  middleware de requête, un simple `next()` en `off`.
- **`backend/src/config/tenant-rls-extension.ts`** : l'extension Prisma, installée par
  `database.ts` **seulement en `enforce`**. Chaque opération part dans une transaction de
  lot `SELECT set_config('app.client_id', …, true), set_config('app.rls_bypass', …, true)`
  puis la requête. `SET LOCAL` (le `true`) est la seule forme sûre derrière le pooler
  Neon en mode transaction : une valeur de session fuirait vers la requête suivante d'un
  autre client sur la même connexion. Au démarrage, `reportRlsPosture` dit dans les
  journaux si la RLS est réellement active ou inerte (connecté en propriétaire).
- **Câblage** : `server.ts` monte `tenantContextMiddleware()` avant les routes ;
  `clientMiddleware` appelle `narrowToTenant(client.id)`. Une seule lecture en travers
  dans une route resserrée était connue, elle est enveloppée (`runAsSystem`).

**Portée par défaut : système.** Toute requête démarre en contournement et seule
`clientMiddleware` resserre. Le portail client (la surface où une clause oubliée fuit)
est fermé par défaut, tout le reste reste ouvert comme aujourd'hui. Un identifiant de
client illisible ne retombe jamais sur le contournement : il ne voit aucune ligne.

## 3. Activer (gestes du propriétaire)

Prérequis : la migration est déployée (`npx prisma migrate status` à jour). Aucun geste
ci-dessous n'est irréversible ; le retour arrière est au §6.

1. **Créer le rôle en SQL**, dans l'éditeur SQL de Neon, connecté avec le rôle
   propriétaire (`neondb_owner` en général). Ne pas le créer depuis l'onglet « Roles » de
   la console : ces rôles reçoivent des droits étendus, à vérifier avant tout usage.

   ```sql
   CREATE ROLE qwillio_app LOGIN PASSWORD '<mot de passe fort>' NOSUPERUSER NOBYPASSRLS NOCREATEROLE NOCREATEDB;
   GRANT USAGE ON SCHEMA public TO qwillio_app;
   GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA public TO qwillio_app;
   GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA public TO qwillio_app;
   -- Les tables créées par les migrations futures (toujours jouées par le propriétaire) :
   ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
     GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO qwillio_app;
   ALTER DEFAULT PRIVILEGES FOR ROLE neondb_owner IN SCHEMA public
     GRANT USAGE, SELECT ON SEQUENCES TO qwillio_app;
   ```

   Vérifier : `SELECT rolname, rolbypassrls, rolsuper FROM pg_roles WHERE rolname = 'qwillio_app';`
   doit rendre `f`, `f`. Et `SELECT tablename FROM pg_policies WHERE policyname = 'tenant_isolation';`
   doit lister les 52 tables du §1.1 (moins celles que la migration a sautées : relire ses
   `NOTICE` dans le journal de déploiement).
2. **Table créée à chaud** : `src/config/db-log-store.ts` crée `bot_log` au démarrage s'il
   manque. `qwillio_app` n'a pas le droit `CREATE` : faire démarrer l'application une fois
   en propriétaire avant la bascule (la table existe alors), ou la créer à la main.
3. **Staging d'abord** (une branche Neon suffit) : sur un service Render de recette,
   - `DATABASE_URL` = URL **poolée** de la branche, utilisateur `qwillio_app` ;
   - `DATABASE_URL_UNPOOLED` **reste en propriétaire** : `prisma migrate deploy` passe par
     elle (`directUrl` du schéma) et doit garder les droits DDL ;
   - `TENANT_RLS=enforce`.
   Le journal de démarrage doit dire `[rls] TENANT_RLS=enforce, connecté en qwillio_app`.
   S'il dit « INERTE », la connexion est encore en propriétaire.
4. Dérouler la recette du §4. Puis seulement, mêmes trois variables sur `qwillio-eu`.

## 4. Recette en `enforce` (staging)

La RLS ne lève pas d'erreur : elle rend **moins de lignes**. Un défaut se voit donc comme
une liste vide, pas comme un 500. À vérifier avec deux comptes clients A et B :
- Portail A : appels, rendez-vous (calendrier, recherche, annulation), leads, CRM,
  base de connaissances, lacunes, numéros (ajouter un numéro déjà routé chez B doit
  répondre 409), facturation, agents. Rien de B ne doit apparaître, rien de A ne doit
  manquer.
- Appel réel entrant sur la ligne de A (pont voix, contexte système) : profil lu,
  réservation écrite, compte rendu de fin d'appel enregistré.
- Webhook Stripe de test, tâches planifiées (journaux sans `[prisma]` inhabituels),
  admin (liste des clients, fiche d'un client), agence, affiliation.
- Latence : en `enforce`, chaque requête coûte une transaction de lot (BEGIN, deux
  instructions, COMMIT). Comparer `voice:audit` avant et après sur un appel.

## 5. Limites connues

- **Transactions interactives** : dans `prisma.$transaction(async tx => …)`, une requête
  faite sur `prisma` au lieu de `tx` part sur une autre connexion, sans paramétrage, et ne
  voit aucune ligne de locataire sous `qwillio_app`. Utiliser `tx`.
- **Clients Prisma hors extension** : `basePrisma` (sonde `SELECT 1` de
  `db-round-trip.ts`, attente de réveil au démarrage) et le `new PrismaClient()` de
  `trial-abuse.service.ts` ne passent pas par l'extension. Ils ne lisent aujourd'hui
  aucune table de locataire ; un usage futur sur une telle table ne verrait rien sous
  `qwillio_app`. Passer par `prisma`.
- **Migration au démarrage** (`AUTO_MIGRATE`) : `prisma migrate deploy` passe par
  `DATABASE_URL_UNPOOLED`, d'où l'obligation de la garder en propriétaire.
- **Code hors contexte asynchrone** : une bibliothèque qui perd l'`AsyncLocalStorage`
  (rappel non promisifié) retombe en système, c'est-à-dire le comportement d'aujourd'hui.
  Ouvert par défaut hors portail, jamais l'inverse.
- **Pas encore couvert** : `clients`, `users` (§1.1), et le contrôle des lectures en
  travers dans les services appelés depuis le portail (recette du §4).
- **Jamais exercé contre une vraie base** : écrit sans base disponible, testé par des
  tests unitaires et des tests de source. C'est la raison du staging obligatoire.

## 6. Retour arrière

Du plus rapide au plus complet, chacun suffit à revenir au comportement d'avant :
1. **Retirer `TENANT_RLS`** (ou le mettre à `off`) sur Render et redéployer :
   l'extension n'est plus installée.
2. **Remettre `DATABASE_URL` en propriétaire** : la RLS ne s'applique plus du tout
   (pas de `FORCE`), quelle que soit la valeur de `TENANT_RLS`.
3. **Retirer les politiques**, si un jour il le faut : une NOUVELLE migration (ne jamais
   modifier ni supprimer `20261205000000_tenant_rls_policies`, elle a tourné en
   production) qui fait, pour chaque table, `ALTER TABLE … DISABLE ROW LEVEL SECURITY`
   puis `DROP POLICY IF EXISTS tenant_isolation ON …`, dans une boucle `DO` avec le même
   test d'existence.
4. Le rôle : `REASSIGN OWNED BY qwillio_app TO neondb_owner; DROP OWNED BY qwillio_app; DROP ROLE qwillio_app;`
   (seulement une fois plus aucun service ne s'y connecte).
