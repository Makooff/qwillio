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
