// OpenAPI 3.1 document for REST v1, generated from the zod contracts in ./schemas.
import { z } from 'zod';
import { API_SCOPES, SCOPE_LABEL } from '@/modules/api-keys/service';
import { createLeadBody, createLeadResponse, errorBody, formBody, leadView, listingsQuery, listingsResponse, listingView } from './schemas';
import { sendWhatsAppBody, whatsappMessageView, whatsappTemplatesView } from './whatsapp-schemas';

type Json = Record<string, unknown>;

function schema(s: z.ZodType, io: 'input' | 'output' = 'output'): Json {
  const out = z.toJSONSchema(s, { io, target: 'draft-2020-12', unrepresentable: 'any' }) as Json;
  delete out.$schema;
  return out;
}

/** Component schemas with cross references as #/components/schemas/{id}. */
function components(entries: Record<string, z.ZodType>, io: 'input' | 'output'): Record<string, Json> {
  const reg = z.registry<{ id: string }>();
  for (const [id, s] of Object.entries(entries)) reg.add(s, { id });
  const { schemas } = z.toJSONSchema(reg, { io, unrepresentable: 'any', uri: (id) => `#/components/schemas/${id}` }) as unknown as { schemas: Record<string, Json> };
  for (const v of Object.values(schemas)) {
    delete v.$schema;
    delete v.$id;
  }
  return schemas;
}

function queryParams(s: z.ZodObject): Json[] {
  const js = schema(s, 'input') as { properties?: Record<string, Json>; required?: string[] };
  return Object.entries(js.properties ?? {}).map(([name, sch]) => ({ name, in: 'query', required: js.required?.includes(name) ?? false, schema: sch }));
}

const err = (description: string) => ({ description, content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } } });
const common = { '401': err('Missing, unknown, revoked or expired key'), '403': err('Key lacks the scope'), '429': err('Rate limited. See Retry-After') };

export function buildOpenApi(serverUrl: string): Json {
  return {
    openapi: '3.1.0',
    info: {
      title: 'Pranjal OS public API',
      version: '1.0.0',
      description: 'Post leads, read lead status and published listings, send WhatsApp messages. Authenticate with an API key from Settings, API keys.',
    },
    servers: [{ url: `${serverUrl.replace(/\/$/, '')}/api/v1` }],
    security: [{ bearer: [] }],
    paths: {
      '/leads': {
        post: {
          operationId: 'createLead',
          summary: 'Create a lead',
          description: 'De-duplicates by phone, records consent, routes to an agent and attributes to the campaign whose code equals utm_campaign. Scope: leads:write.',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateLead' } } } },
          responses: {
            '201': { description: 'New lead', content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateLeadResult' } } } },
            '200': { description: 'Existing lead updated (duplicate phone)', content: { 'application/json': { schema: { $ref: '#/components/schemas/CreateLeadResult' } } } },
            '422': err('Validation failed'),
            ...common,
          },
        },
      },
      '/leads/{code}': {
        get: {
          operationId: 'getLead',
          summary: 'Read a lead by code',
          description: 'Scope: leads:read. The phone is masked. Every read is audited.',
          parameters: [{ name: 'code', in: 'path', required: true, schema: { type: 'string', example: 'L-10421' } }],
          responses: {
            '200': { description: 'Lead', content: { 'application/json': { schema: { $ref: '#/components/schemas/Lead' } } } },
            '404': err('No lead with this code'),
            ...common,
          },
        },
      },
      '/listings': {
        get: {
          operationId: 'listListings',
          summary: 'Published listings',
          description: 'Scope: listings:read. Only listings shown on the public website.',
          parameters: queryParams(listingsQuery),
          responses: {
            '200': { description: 'A page of listings', content: { 'application/json': { schema: { $ref: '#/components/schemas/ListingPage' } } } },
            '422': err('Bad query'),
            ...common,
          },
        },
      },
      '/whatsapp/messages': {
        post: {
          operationId: 'sendWhatsApp',
          summary: 'Send a WhatsApp message to a contact',
          description: 'Scope: whatsapp:send. The number must belong to a contact. Text, buttons and lists need a message from the customer in the last 24 hours; otherwise send an approved template. Opt-outs are respected.',
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/SendWhatsApp' } } } },
          responses: {
            '201': { description: 'Accepted by WhatsApp', content: { 'application/json': { schema: { $ref: '#/components/schemas/WhatsAppMessage' } } } },
            '409': err('Not sent: closed window, opt-out, or WhatsApp refused it'),
            '422': err('Validation failed'),
            ...common,
          },
        },
      },
      '/whatsapp/messages/{id}': {
        get: {
          operationId: 'getWhatsAppMessage',
          summary: 'Delivery status of a WhatsApp message',
          description: 'Scope: whatsapp:read.',
          parameters: [{ name: 'id', in: 'path', required: true, schema: { type: 'string', format: 'uuid' } }],
          responses: {
            '200': { description: 'Message', content: { 'application/json': { schema: { $ref: '#/components/schemas/WhatsAppMessage' } } } },
            '404': err('No such message'),
            ...common,
          },
        },
      },
      '/whatsapp/templates': {
        get: {
          operationId: 'listWhatsAppTemplates',
          summary: 'Approved WhatsApp templates',
          description: 'Scope: whatsapp:read.',
          responses: { '200': { description: 'Templates', content: { 'application/json': { schema: { $ref: '#/components/schemas/WhatsAppTemplates' } } } }, ...common },
        },
      },
      '/forms/{formKey}': {
        post: {
          operationId: 'submitForm',
          summary: 'Embedded form submission',
          description: 'Used by /embed/form.js. No API key: the Origin must be on the form allowlist. Rate limited per IP and phone.',
          security: [],
          parameters: [{ name: 'formKey', in: 'path', required: true, schema: { type: 'string', example: 'fk_AbCdEf123456' } }],
          requestBody: { required: true, content: { 'application/json': { schema: { $ref: '#/components/schemas/FormSubmission' } } } },
          responses: {
            '201': { description: 'Lead captured' },
            '403': err('Origin not allowed'),
            '404': err('Form not active'),
            '422': err('Validation failed'),
            '429': err('Rate limited'),
          },
        },
      },
    },
    components: {
      securitySchemes: {
        bearer: {
          type: 'http',
          scheme: 'bearer',
          description: `Key format pos_{prefix}_{secret}. Scopes: ${API_SCOPES.map((s) => `${s} (${SCOPE_LABEL[s]})`).join(', ')}.`,
        },
      },
      schemas: {
        ...components({ CreateLead: createLeadBody, FormSubmission: formBody, SendWhatsApp: sendWhatsAppBody }, 'input'),
        ...components({ CreateLeadResult: createLeadResponse, Lead: leadView, Listing: listingView, ListingPage: listingsResponse, WhatsAppMessage: whatsappMessageView, WhatsAppTemplates: whatsappTemplatesView, Error: errorBody }, 'output'),
      },
    },
  };
}
