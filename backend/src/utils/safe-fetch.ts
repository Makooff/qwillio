import { promises as dns } from 'dns';
import net from 'net';

/**
 * Lire une page publique d'un client sans devenir un proxy vers notre réseau.
 *
 * `crmSyncService.validateWebhookUrl` ne regarde que le NOM d'hôte: un domaine
 * public qui résout vers 10.0.0.1 ou 169.254.169.254 (les métadonnées du
 * fournisseur cloud) passe. Ici l'adresse RÉSOLUE est contrôlée, à chaque saut
 * de redirection (suivies à la main, jamais par `fetch`), ports 80/443 seuls.
 *
 * Reste connu, et assumé: entre notre résolution et celle de `fetch`, un DNS
 * malveillant peut répondre autre chose (rebinding). La fenêtre est de quelques
 * millisecondes, la réponse n'est que du texte rendu au gérant, et rien n'est
 * envoyé avec des identifiants.
 */

export class UnsafeUrlError extends Error {
  constructor(public readonly reason: string) { super(`unsafe_url:${reason}`); }
}

export type Resolver = (host: string) => Promise<string[]>;
export const systemResolver: Resolver = async host => (await dns.lookup(host, { all: true })).map(a => a.address);

export function isPrivateAddress(ip: string): boolean {
  if (net.isIPv4(ip)) {
    const [a, b] = ip.split('.').map(Number);
    return a === 0 || a === 10 || a === 127 || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)
      || (a === 192 && b === 168) || (a === 100 && b >= 64 && b <= 127) || a >= 224 || (a === 192 && b === 0)
      || (a === 198 && (b === 18 || b === 19));
  }
  if (net.isIPv6(ip)) {
    const low = ip.toLowerCase();
    const mapped = low.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isPrivateAddress(mapped[1]);
    return low === '::' || low === '::1' || low.startsWith('fc') || low.startsWith('fd') || low.startsWith('fe8')
      || low.startsWith('fe9') || low.startsWith('fea') || low.startsWith('feb') || low.startsWith('ff');
  }
  return true;
}

export async function assertPublicUrl(raw: string, resolve: Resolver = systemResolver): Promise<URL> {
  let url: URL;
  try { url = new URL(raw); } catch { throw new UnsafeUrlError('invalid'); }
  if (url.protocol !== 'https:' && url.protocol !== 'http:') throw new UnsafeUrlError('protocol');
  if (url.username || url.password) throw new UnsafeUrlError('credentials');
  if (url.port && url.port !== '80' && url.port !== '443') throw new UnsafeUrlError('port');
  const host = url.hostname.replace(/^\[|\]$/g, '');
  if (!host || host === 'localhost' || host.endsWith('.localhost') || host.endsWith('.local') || host.endsWith('.internal')) {
    throw new UnsafeUrlError('host');
  }
  const addresses = net.isIP(host) ? [host] : await resolve(host).catch(() => [] as string[]);
  if (addresses.length === 0) throw new UnsafeUrlError('unresolved');
  if (addresses.some(isPrivateAddress)) throw new UnsafeUrlError('private');
  return url;
}

export interface SafeFetchOptions {
  request?: typeof fetch;
  resolve?: Resolver;
  maxBytes?: number;
  timeoutMs?: number;
  maxRedirects?: number;
  userAgent?: string;
}

export interface SafeFetchResult { url: string; status: number; contentType: string; body: string }

/** GET d'une URL publique, redirections contrôlées, corps borné. */
export async function safeFetchText(raw: string, opts: SafeFetchOptions = {}): Promise<SafeFetchResult> {
  const request = opts.request ?? ((...a: Parameters<typeof fetch>) => fetch(...a));
  const maxBytes = opts.maxBytes ?? 1_500_000;
  let current = raw;
  for (let hop = 0; hop <= (opts.maxRedirects ?? 4); hop++) {
    const url = await assertPublicUrl(current, opts.resolve);
    const res = await request(url.toString(), {
      method: 'GET',
      redirect: 'manual',
      headers: { 'User-Agent': opts.userAgent ?? 'QwillioBot/1.0 (+https://qwillio.com)', Accept: 'text/html,text/plain;q=0.9,*/*;q=0.1' },
      signal: AbortSignal.timeout(opts.timeoutMs ?? 8_000),
    });
    if (res.status >= 300 && res.status < 400) {
      const location = res.headers.get('location');
      if (!location) throw new UnsafeUrlError('redirect');
      current = new URL(location, url).toString();
      continue;
    }
    const contentType = (res.headers.get('content-type') || '').toLowerCase();
    const declared = Number(res.headers.get('content-length') || 0);
    if (declared > maxBytes) throw new UnsafeUrlError('too_large');
    const reader = res.body?.getReader();
    const chunks: Uint8Array[] = [];
    let size = 0;
    if (reader) {
      for (;;) {
        const { done, value } = await reader.read();
        if (done) break;
        size += value.byteLength;
        if (size > maxBytes) { await reader.cancel().catch(() => undefined); break; }
        chunks.push(value);
      }
    }
    return { url: url.toString(), status: res.status, contentType, body: Buffer.concat(chunks).toString('utf8') };
  }
  throw new UnsafeUrlError('too_many_redirects');
}
