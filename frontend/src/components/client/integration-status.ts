import { AlertTriangle, Check, Clock, Link2 } from '../icons';
import { pt, type PortalLang } from '../../locales/portal';

/**
 * L'état d'une intégration, lu sur UNE source: `/crm/integrations/catalog`.
 *
 * La page Intégrations et la page Réceptionniste le disaient chacune à leur
 * façon, et la seconde affichait « Bientôt » sur Outlook alors que le catalogue
 * le servait déjà en natif. Deux lectures d'un même état finissent toujours
 * par diverger: celle-ci est la seule.
 */
export type IntegrationVerb = 'read_live' | 'write_after' | 'notify';
export type IntegrationTransport = 'native' | 'relay' | 'planned';

export interface IntegrationEntry {
  id: string;
  name: string;
  verbs: IntegrationVerb[];
  transport: IntegrationTransport;
  setup: 'url' | 'oauth' | 'apiKey' | 'none';
  benefit: string;
  connected: boolean;
  /* L'adresse du compte branché (Google/Outlook), rendue par le catalogue pour
     qu'on sache QUEL agenda est connecté. Absente pour les intégrations qui
     n'ont pas de compte d'agenda (Slack, webhooks…). */
  accountEmail?: string | null;
  /* Le fournisseur refuse le jeton enregistré: l'agenda ne répond plus tant que
     le client ne l'a pas reconnecté. */
  needsReconnect?: boolean;
}

export const INTEGRATIONS_CATALOG_URL = '/crm/integrations/catalog';

/** L'état réel, dit en un mot. Aucun n'est décoratif. */
export function integrationBadge(entry: Pick<IntegrationEntry, 'connected' | 'transport' | 'needsReconnect'>, lang: PortalLang = 'fr'): { label: string; cls: string; icon: typeof Check } {
  if (entry.connected && entry.needsReconnect) {
    return { label: pt('int.badge.reconnect', lang), cls: 'text-[#F59E0B] bg-[#F59E0B]/10', icon: AlertTriangle };
  }
  if (entry.connected) {
    return { label: pt('int.badge.connected', lang), cls: 'text-[#4ade80] bg-[#4ade80]/10', icon: Check };
  }
  if (entry.transport === 'native') {
    return { label: pt('int.badge.available', lang), cls: 'text-portal-ink bg-white/[0.06]', icon: Link2 };
  }
  if (entry.transport === 'relay') {
    return { label: pt('int.badge.relay', lang), cls: 'text-portal-sec bg-white/[0.04]', icon: Link2 };
  }
  return { label: pt('int.badge.soon', lang), cls: 'text-portal-sec bg-white/[0.04]', icon: Clock };
}
