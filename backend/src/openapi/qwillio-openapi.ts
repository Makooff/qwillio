import { WEBHOOK_API_VERSION, WEBHOOK_EVENTS } from '../services/webhooks/events';
import { DEFAULT_TOLERANCE_SECONDS, DELIVERY_HEADER, EVENT_HEADER, SIGNATURE_HEADER } from '../services/webhooks/signature';
import { MAX_ATTEMPTS } from '../services/webhooks/retry';

/**
 * Spécification OpenAPI 3.1 de l'API publique (clé d'API) et des webhooks
 * sortants, servie à GET /api/public/openapi.json.
 *
 * Écrite en TypeScript plutôt qu'en YAML: les noms d'en-têtes, la liste des
 * événements et le nombre d'essais viennent du code qui les applique, donc la
 * documentation ne peut pas les contredire. Un test lit `public-api.routes.ts`
 * et exige que chaque route y figure.
 */

const nullableString = { type: ['string', 'null'] } as const;
const nullableInt = { type: ['integer', 'null'] } as const;
const nullableDate = { type: ['string', 'null'], format: 'date-time' } as const;

const paginationParams = [
  { name: 'limit', in: 'query', schema: { type: 'integer', minimum: 1, maximum: 200, default: 50 } },
  { name: 'offset', in: 'query', schema: { type: 'integer', minimum: 0, default: 0 } },
  {
    name: 'since', in: 'query', schema: { type: 'string', format: 'date-time' },
    description: 'Only return records on or after this instant. Ignored when unreadable.',
  },
];

const errors = {
  '401': { description: 'Missing or invalid API key.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
  '403': { description: 'Plan does not include the API, subscription inactive, or key lacks the permission.', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
  '429': { description: 'Rate limited (120 requests per minute per key).', content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } },
};

function listResponse(itemRef: string) {
  return {
    description: 'A page of records.',
    content: {
      'application/json': {
        schema: {
          type: 'object',
          required: ['data', 'pagination'],
          properties: {
            data: { type: 'array', items: { $ref: itemRef } },
            pagination: { $ref: '#/components/schemas/Pagination' },
          },
        },
      },
    },
  };
}

const signatureDescription = [
  `Every delivery is a POST with a JSON body and three headers: \`${SIGNATURE_HEADER}\`, \`${EVENT_HEADER}\` and \`${DELIVERY_HEADER}\`.`,
  `\`${SIGNATURE_HEADER}: t=<unix seconds>,v1=<hex>\` where v1 is HMAC-SHA256 of \`<t>.<raw body>\` keyed with the endpoint signing secret (\`whsec_...\`).`,
  `Verify against the RAW body before parsing, compare in constant time, and reject timestamps older than ${DEFAULT_TOLERANCE_SECONDS} seconds.`,
  `Answer with any 2xx within 10 seconds. Anything else is retried up to ${MAX_ATTEMPTS} attempts over about 24 hours (1 min, 10 min, 1 h, 6 h, 16 h).`,
  'Deliveries can arrive more than once and out of order: deduplicate on the event `id`.',
].join('\n\n');

function webhookOperation(event: string, dataRef: string, summary: string) {
  return {
    post: {
      summary,
      description: signatureDescription,
      parameters: [
        { name: SIGNATURE_HEADER, in: 'header', required: true, schema: { type: 'string' }, example: 't=1733390000,v1=5257a869e7ec...' },
        { name: EVENT_HEADER, in: 'header', required: true, schema: { type: 'string', const: event } },
        { name: DELIVERY_HEADER, in: 'header', required: true, schema: { type: 'string', format: 'uuid' } },
      ],
      requestBody: {
        required: true,
        content: {
          'application/json': {
            schema: {
              allOf: [
                { $ref: '#/components/schemas/WebhookEnvelope' },
                { type: 'object', properties: { type: { const: event }, data: { $ref: dataRef } } },
              ],
            },
          },
        },
      },
      responses: { '2XX': { description: 'Acknowledged. Any other status is retried.' } },
    },
  };
}

const booking = {
  type: 'object',
  properties: {
    id: { type: 'string', format: 'uuid' },
    callId: { ...nullableString, description: 'The call during which the appointment was taken, when known.' },
    customerName: { type: 'string' },
    customerPhone: nullableString,
    customerEmail: nullableString,
    bookingDate: { type: 'string', format: 'date', description: 'Calendar day (YYYY-MM-DD) in the business time zone.' },
    bookingTime: { ...nullableString, description: 'HH:MM, business local time.' },
    serviceType: nullableString,
    partySize: nullableInt,
    specialRequests: nullableString,
    status: { type: 'string', description: 'confirmed or cancelled for appointments taken by the receptionist.' },
    createdAt: { type: 'string', format: 'date-time' },
  },
};

export const openApiSpec = {
  openapi: '3.1.0',
  info: {
    title: 'Qwillio API',
    version: '1.0.0',
    description:
      'Read-only access to your calls, leads and appointments, plus signed outbound webhooks. '
      + 'Authenticate with an API key created in the portal (Integrations, Developers), sent as `X-API-Key` or `Authorization: Bearer`. '
      + 'Available on the Enterprise plan.',
  },
  servers: [{ url: 'https://qwillio-eu.onrender.com/api/v1', description: 'Production' }],
  security: [{ apiKey: [] }, { bearer: [] }],
  tags: [{ name: 'Account' }, { name: 'Calls' }, { name: 'Leads' }, { name: 'Bookings' }],
  paths: {
    '/me': {
      get: {
        tags: ['Account'],
        operationId: 'getAccount',
        summary: 'The account that owns the API key',
        responses: {
          '200': {
            description: 'Account.',
            content: { 'application/json': { schema: { type: 'object', properties: { data: { $ref: '#/components/schemas/Account' } } } } },
          },
          ...errors,
        },
      },
    },
    '/calls': {
      get: {
        tags: ['Calls'],
        operationId: 'listCalls',
        summary: 'List calls, newest first',
        parameters: [
          ...paginationParams,
          { name: 'includeSpam', in: 'query', schema: { type: 'boolean', default: false }, description: 'Spam calls are excluded unless true.' },
        ],
        responses: { '200': listResponse('#/components/schemas/Call'), ...errors },
      },
    },
    '/leads': {
      get: {
        tags: ['Leads'],
        operationId: 'listLeads',
        summary: 'List calls qualified as leads, newest first',
        parameters: paginationParams,
        responses: { '200': listResponse('#/components/schemas/Lead'), ...errors },
      },
    },
    '/bookings': {
      get: {
        tags: ['Bookings'],
        operationId: 'listBookings',
        summary: 'List appointments, by date ascending',
        parameters: paginationParams,
        responses: { '200': listResponse('#/components/schemas/Booking'), ...errors },
      },
    },
  },
  webhooks: {
    'call.completed': webhookOperation('call.completed', '#/components/schemas/CallEventData', 'A call has ended and been analysed (spam excluded).'),
    'lead.created': webhookOperation('lead.created', '#/components/schemas/LeadEventData', 'A completed call was qualified as a lead.'),
    'booking.created': webhookOperation('booking.created', '#/components/schemas/Booking', 'An appointment was booked.'),
    'booking.rescheduled': webhookOperation('booking.rescheduled', '#/components/schemas/BookingRescheduled', 'An appointment was moved.'),
    'booking.cancelled': webhookOperation('booking.cancelled', '#/components/schemas/Booking', 'An appointment was cancelled.'),
  },
  components: {
    securitySchemes: {
      apiKey: { type: 'apiKey', in: 'header', name: 'X-API-Key' },
      bearer: { type: 'http', scheme: 'bearer', description: 'The same API key, as a bearer token.' },
    },
    schemas: {
      Error: {
        type: 'object',
        required: ['error'],
        properties: { error: { type: 'string' }, message: { type: 'string' } },
      },
      Pagination: {
        type: 'object',
        required: ['total', 'limit', 'offset'],
        properties: { total: { type: 'integer' }, limit: { type: 'integer' }, offset: { type: 'integer' } },
      },
      Account: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          businessName: { type: 'string' },
          businessType: nullableString,
          planType: nullableString,
          subscriptionStatus: nullableString,
          vapiPhoneNumber: { ...nullableString, description: 'The inbound number of the account (historical column name).' },
          agentLanguage: nullableString,
          monthlyMinutesQuota: nullableInt,
          createdAt: { type: 'string', format: 'date-time' },
        },
      },
      Call: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          callerNumber: nullableString,
          callerName: nullableString,
          direction: nullableString,
          startedAt: nullableDate,
          endedAt: nullableDate,
          durationSeconds: nullableInt,
          status: nullableString,
          summary: nullableString,
          sentiment: nullableString,
          outcome: nullableString,
          transcript: nullableString,
          recordingUrl: nullableString,
          isLead: { type: 'boolean' },
          leadScore: nullableInt,
          isSpam: { type: 'boolean' },
          tags: { type: 'array', items: { type: 'string' } },
        },
      },
      Lead: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid', description: 'The call id.' },
          callerName: nullableString,
          callerNumber: nullableString,
          emailCollected: nullableString,
          startedAt: nullableDate,
          leadScore: nullableInt,
          summary: nullableString,
          outcome: nullableString,
          tags: { type: 'array', items: { type: 'string' } },
        },
      },
      Booking: booking,
      BookingRescheduled: {
        allOf: [
          booking,
          {
            type: 'object',
            properties: {
              previous: {
                type: 'object',
                properties: { bookingDate: { type: ['string', 'null'], format: 'date' }, bookingTime: nullableString },
              },
            },
          },
        ],
      },
      CallEventData: {
        type: 'object',
        properties: {
          id: { type: 'string', format: 'uuid' },
          callerNumber: nullableString,
          callerName: nullableString,
          direction: nullableString,
          startedAt: nullableDate,
          endedAt: nullableDate,
          durationSeconds: nullableInt,
          status: nullableString,
          summary: nullableString,
          sentiment: nullableString,
          outcome: nullableString,
          transcript: { ...nullableString, description: 'Truncated to 50,000 characters.' },
          bookingRequested: { type: 'boolean' },
          isLead: { type: 'boolean' },
          leadScore: nullableInt,
          tags: { type: 'array', items: { type: 'string' } },
        },
      },
      LeadEventData: {
        type: 'object',
        properties: {
          callId: { type: 'string', format: 'uuid' },
          callerName: nullableString,
          callerNumber: nullableString,
          email: nullableString,
          leadScore: nullableInt,
          summary: nullableString,
          outcome: nullableString,
          tags: { type: 'array', items: { type: 'string' } },
          startedAt: nullableDate,
        },
      },
      WebhookEnvelope: {
        type: 'object',
        required: ['id', 'type', 'apiVersion', 'createdAt', 'data'],
        properties: {
          id: { type: 'string', description: 'Event id (evt_...). Stable across retries and manual resends: deduplicate on it.' },
          type: { type: 'string', enum: [...WEBHOOK_EVENTS, 'ping'] },
          apiVersion: { type: 'string', const: WEBHOOK_API_VERSION },
          createdAt: { type: 'string', format: 'date-time' },
          data: { type: 'object' },
        },
      },
    },
  },
} as const;
