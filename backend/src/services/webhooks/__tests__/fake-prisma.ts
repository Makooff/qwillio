/* Une base en mémoire, juste assez pour les deux tables des webhooks: les
   tests vérifient le cloisonnement et les transitions, donc un WHERE qui
   oublie le clientId doit réellement trouver la ligne d'un autre client. */

type Row = Record<string, any>;

function matches(row: Row, where: Row | undefined): boolean {
  if (!where) return true;
  for (const [key, cond] of Object.entries(where)) {
    if (key === 'OR') {
      if (!(cond as Row[]).some(c => matches(row, c))) return false;
      continue;
    }
    const v = row[key];
    if (cond !== null && typeof cond === 'object' && !(cond instanceof Date)) {
      if ('has' in cond && !(Array.isArray(v) && v.includes(cond.has))) return false;
      if ('in' in cond && !cond.in.includes(v)) return false;
      if ('lte' in cond && !(v !== null && v !== undefined && v <= cond.lte)) return false;
      if ('lt' in cond && !(v !== null && v !== undefined && v < cond.lt)) return false;
      if ('gte' in cond && !(v !== null && v !== undefined && v >= cond.gte)) return false;
    } else if (v !== cond) {
      return false;
    }
  }
  return true;
}

function apply(row: Row, data: Row) {
  for (const [k, v] of Object.entries(data)) {
    if (v && typeof v === 'object' && 'increment' in v) row[k] = (row[k] ?? 0) + v.increment;
    else row[k] = v;
  }
}

function project(row: Row | null | undefined, select?: Row): Row | null {
  if (!row) return null;
  if (!select) return { ...row };
  const out: Row = {};
  for (const k of Object.keys(select)) if (select[k] === true) out[k] = row[k];
  return out;
}

let seq = 0;
const id = () => `id_${++seq}`;

export function makeFakePrisma() {
  const endpoints: Row[] = [];
  const deliveries: Row[] = [];
  const withEndpoint = (d: Row, select?: Row) => {
    const out = { ...d };
    if (select?.endpoint) out.endpoint = { ...endpoints.find(e => e.id === d.endpointId) };
    return out;
  };

  const prisma = {
    webhookEndpoint: {
      findMany: async ({ where, select }: Row = {}) => endpoints.filter(r => matches(r, where)).map(r => project(r, select)),
      findFirst: async ({ where, select }: Row = {}) => project(endpoints.find(x => matches(x, where)), select),
      count: async ({ where }: Row = {}) => endpoints.filter(r => matches(r, where)).length,
      create: async ({ data, select }: Row) => {
        const r = { id: id(), enabled: true, consecutiveFailures: 0, disabledReason: null, disabledAt: null,
          lastSuccessAt: null, lastFailureAt: null, description: null, createdAt: new Date(), ...data };
        endpoints.push(r);
        return project(r, select);
      },
      updateMany: async ({ where, data }: Row) => {
        const hit = endpoints.filter(r => matches(r, where));
        hit.forEach(r => apply(r, data));
        return { count: hit.length };
      },
      deleteMany: async ({ where }: Row) => {
        let count = 0;
        for (let i = endpoints.length - 1; i >= 0; i--) {
          if (matches(endpoints[i], where)) {
            const gone = endpoints.splice(i, 1)[0];
            for (let j = deliveries.length - 1; j >= 0; j--) if (deliveries[j].endpointId === gone.id) deliveries.splice(j, 1);
            count++;
          }
        }
        return { count };
      },
    },
    webhookDelivery: {
      createMany: async ({ data, skipDuplicates }: Row) => {
        let count = 0;
        for (const d of data as Row[]) {
          const dup = d.dedupeKey && deliveries.some(x => x.endpointId === d.endpointId && x.dedupeKey === d.dedupeKey);
          if (dup) { if (skipDuplicates) continue; throw Object.assign(new Error('unique'), { code: 'P2002' }); }
          deliveries.push({ id: id(), attempts: 0, createdAt: new Date(), dedupeKey: null, ...d });
          count++;
        }
        return { count };
      },
      create: async ({ data }: Row) => {
        const r = { id: id(), attempts: 0, createdAt: new Date(), dedupeKey: null, ...data };
        deliveries.push(r);
        return { ...r };
      },
      findMany: async ({ where, take }: Row = {}) => deliveries.filter(r => matches(r, where)).slice(0, take ?? 1e9).map(r => ({ ...r })),
      findFirst: async ({ where, select }: Row = {}) => { const r = deliveries.find(x => matches(x, where)); return r ? withEndpoint(r, select) : null; },
      findUnique: async ({ where, select }: Row) => { const r = deliveries.find(x => x.id === where.id); return r ? withEndpoint(r, select) : null; },
      updateMany: async ({ where, data }: Row) => {
        const hit = deliveries.filter(r => matches(r, where));
        hit.forEach(r => apply(r, data));
        return { count: hit.length };
      },
    },
    clientCall: { findFirst: async () => null as Row | null },
    clientBooking: { findFirst: async () => null as Row | null },
    client: { findUnique: async () => ({ contactEmail: 'owner@example.com', businessName: 'Cabinet' }) },
  };
  return { prisma, endpoints, deliveries };
}
