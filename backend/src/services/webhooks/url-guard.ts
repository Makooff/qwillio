import dns from 'dns';
import net from 'net';

/**
 * Garde SSRF des webhooks sortants.
 *
 * Une URL de webhook est une adresse que le CLIENT choisit et que NOTRE
 * serveur appelle. Sans garde, `http://169.254.169.254/` (métadonnées du
 * cloud) ou `http://localhost:5432` deviennent joignables depuis un
 * formulaire du portail.
 *
 * Trois couches, et il faut les trois:
 *  1. la forme (`assertWebhookUrlShape`): https en production, pas
 *     d'identifiants dans l'URL, pas d'IP littérale privée;
 *  2. la résolution à l'ENREGISTREMENT (`assertSafeWebhookUrl`): chaque
 *     adresse que le nom résout doit être publique;
 *  3. la résolution à l'ENVOI (`safeLookup`, passé à `https.request`): le
 *     contrôle refait sur l'adresse à laquelle on se connecte vraiment. Sans
 *     elle, un nom qui résout vers une IP publique à l'enregistrement puis
 *     vers 127.0.0.1 au moment de l'envoi (rebinding DNS) passerait.
 */

const blocked = new net.BlockList();
// IPv4
blocked.addSubnet('0.0.0.0', 8, 'ipv4');
blocked.addSubnet('10.0.0.0', 8, 'ipv4');
blocked.addSubnet('100.64.0.0', 10, 'ipv4');
blocked.addSubnet('127.0.0.0', 8, 'ipv4');
blocked.addSubnet('169.254.0.0', 16, 'ipv4');
blocked.addSubnet('172.16.0.0', 12, 'ipv4');
blocked.addSubnet('192.0.0.0', 24, 'ipv4');
blocked.addSubnet('192.0.2.0', 24, 'ipv4');
blocked.addSubnet('192.168.0.0', 16, 'ipv4');
blocked.addSubnet('198.18.0.0', 15, 'ipv4');
blocked.addSubnet('198.51.100.0', 24, 'ipv4');
blocked.addSubnet('203.0.113.0', 24, 'ipv4');
blocked.addSubnet('224.0.0.0', 4, 'ipv4');
blocked.addSubnet('240.0.0.0', 4, 'ipv4');
// IPv6
blocked.addAddress('::', 'ipv6');
blocked.addAddress('::1', 'ipv6');
blocked.addSubnet('fc00::', 7, 'ipv6');
blocked.addSubnet('fe80::', 10, 'ipv6');
blocked.addSubnet('ff00::', 8, 'ipv6');
blocked.addSubnet('2001:db8::', 32, 'ipv6');
blocked.addSubnet('64:ff9b::', 96, 'ipv6');
blocked.addSubnet('2002::', 16, 'ipv6'); // 6to4: une IPv4 quelconque y est encapsulée

/** Vrai si l'adresse IP littérale ne doit jamais être appelée. */
export function isBlockedAddress(address: string): boolean {
  const family = net.isIP(address);
  if (family === 4) return blocked.check(address, 'ipv4');
  if (family === 6) {
    const lower = address.toLowerCase();
    // IPv4 mappée (::ffff:127.0.0.1): c'est l'IPv4 qui décide.
    const mapped = lower.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return blocked.check(mapped[1], 'ipv4');
    const hexMapped = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMapped) {
      const hi = parseInt(hexMapped[1], 16);
      const lo = parseInt(hexMapped[2], 16);
      return blocked.check(`${hi >> 8}.${hi & 255}.${lo >> 8}.${lo & 255}`, 'ipv4');
    }
    return blocked.check(address, 'ipv6');
  }
  return true;
}

export class UnsafeWebhookUrlError extends Error {
  constructor(public readonly code: string, message: string) {
    super(message);
    this.name = 'UnsafeWebhookUrlError';
  }
}

function isProduction(): boolean {
  return process.env.NODE_ENV === 'production';
}

export function assertWebhookUrlShape(raw: string, opts: { production?: boolean } = {}): URL {
  const production = opts.production ?? isProduction();
  let url: URL;
  try {
    url = new URL(String(raw).trim());
  } catch {
    throw new UnsafeWebhookUrlError('invalid_url', "L'adresse n'est pas une URL valide.");
  }
  if (url.protocol !== 'https:' && !(url.protocol === 'http:' && !production)) {
    throw new UnsafeWebhookUrlError('https_required', "L'adresse doit commencer par https://.");
  }
  if (url.username || url.password) {
    throw new UnsafeWebhookUrlError('credentials_in_url', "L'adresse ne doit pas contenir d'identifiants.");
  }
  if (String(raw).length > 2048) {
    throw new UnsafeWebhookUrlError('too_long', "L'adresse est trop longue.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, '').toLowerCase();
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.internal') || host.endsWith('.local')) {
    throw new UnsafeWebhookUrlError('private_target', "Cette adresse vise un réseau privé ou interne.");
  }
  if (net.isIP(host) && isBlockedAddress(host)) {
    throw new UnsafeWebhookUrlError('private_target', "Cette adresse vise un réseau privé ou interne.");
  }
  return url;
}

export type Resolver = (host: string) => Promise<Array<{ address: string; family: number }>>;

const defaultResolver: Resolver = host => dns.promises.lookup(host, { all: true, verbatim: true });

/** Forme + résolution DNS: toutes les adresses du nom doivent être publiques. */
export async function assertSafeWebhookUrl(raw: string, opts: { production?: boolean; resolve?: Resolver } = {}): Promise<URL> {
  const url = assertWebhookUrlShape(raw, opts);
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (net.isIP(host)) return url;
  let addresses: Array<{ address: string }>;
  try {
    addresses = await (opts.resolve ?? defaultResolver)(host);
  } catch {
    throw new UnsafeWebhookUrlError('dns_failed', "Ce nom de domaine ne se résout pas.");
  }
  if (addresses.length === 0) throw new UnsafeWebhookUrlError('dns_failed', "Ce nom de domaine ne se résout pas.");
  if (addresses.some(a => isBlockedAddress(a.address))) {
    throw new UnsafeWebhookUrlError('private_target', "Cette adresse vise un réseau privé ou interne.");
  }
  return url;
}

/**
 * `lookup` pour `http(s).request`: résout, puis refuse si une adresse est
 * privée. C'est l'adresse retournée ici à laquelle la socket se connecte, donc
 * le contrôle porte sur la connexion réelle.
 */
export function safeLookup(
  hostname: string,
  options: dns.LookupOptions,
  callback: (err: NodeJS.ErrnoException | null, address: string | dns.LookupAddress[], family?: number) => void,
): void {
  dns.lookup(hostname, { ...options, all: true, verbatim: true }, (err, addresses) => {
    if (err) return callback(err, '', 0);
    const list = addresses as dns.LookupAddress[];
    if (!list.length || list.some(a => isBlockedAddress(a.address))) {
      const e = new Error(`Blocked private address for ${hostname}`) as NodeJS.ErrnoException;
      e.code = 'EBLOCKEDADDR';
      return callback(e, '', 0);
    }
    if (options.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}
