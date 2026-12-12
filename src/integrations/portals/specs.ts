// Declarative payload specs per portal. Each portal pushes leads in its own JSON shape.
// The shapes below are our best reading of each portal's partner documentation and must be
// verified against the live account at go-live (see docs/adapters/portals.md). Field paths use
// dot notation and the first non-empty path wins, so small shape differences are tolerated.
import type { LeadIntent, PortalKey } from './types';

export interface PortalSpec {
  key: PortalKey;
  name: string;
  /** lead_sources.key used in the CRM. */
  sourceKey: string;
  paths: {
    id: string[];
    name: string[];
    phone: string[];
    email?: string[];
    message?: string[];
    intent?: string[];
    listingRef?: string[];
    project?: string[];
    locality?: string[];
    bhk?: string[];
    budget?: string[];
    city?: string[];
    receivedAt?: string[];
  };
  /** Maps the portal's own intent words to ours. Keys are lower case. */
  intentMap: Record<string, LeadIntent>;
  /** How the portal proves a push is genuine. 'token' = shared key in header or query, 'hmac' = signed body. */
  verify: 'token' | 'hmac';
  /** Header carrying the token or signature. */
  header: string;
  /** Can we push listings to this portal by feed, or only copy-paste? */
  syndication: 'feed' | 'copy';
}

const COMMON_INTENTS: Record<string, LeadIntent> = {
  buy: 'buy', sale: 'buy', sell: 'buy', resale: 'buy', purchase: 'buy', buyer: 'buy',
  rent: 'rent', rental: 'rent', tenant: 'rent', lease: 'lease', 'pg': 'rent',
  invest: 'invest', investment: 'invest',
};

export const PORTAL_SPECS: Record<PortalKey, PortalSpec> = {
  '99acres': {
    key: '99acres', name: '99acres', sourceKey: '99acres',
    paths: {
      id: ['QueryID', 'query_id', 'LeadId'], name: ['SenderName', 'Name'], phone: ['Mobile', 'Phone', 'SenderMobile'],
      email: ['Email', 'SenderEmail'], message: ['Message', 'Query'], intent: ['QueryType', 'ResCom'],
      listingRef: ['PropertyID', 'ProdId'], project: ['ProjectName'], locality: ['Locality', 'SubLocality'],
      bhk: ['Bedrooms'], budget: ['Price', 'Budget'], city: ['City'], receivedAt: ['QueryDate', 'ReceivedOn'],
    },
    intentMap: COMMON_INTENTS, verify: 'token', header: 'x-api-key', syndication: 'feed',
  },
  magicbricks: {
    key: 'magicbricks', name: 'MagicBricks', sourceKey: 'magicbricks',
    paths: {
      id: ['leadId', 'enquiryId'], name: ['name', 'buyerName'], phone: ['mobile', 'phone'], email: ['email'],
      message: ['comments', 'message'], intent: ['intent', 'transactionType'], listingRef: ['propertyId', 'propId'],
      project: ['projectName'], locality: ['locality'], bhk: ['bedroom', 'bhk'], budget: ['price', 'budget'],
      city: ['city'], receivedAt: ['enquiryDate'],
    },
    intentMap: COMMON_INTENTS, verify: 'token', header: 'x-api-key', syndication: 'feed',
  },
  housing: {
    key: 'housing', name: 'Housing.com', sourceKey: 'housing',
    paths: {
      id: ['lead_id', 'id'], name: ['user.name', 'name'], phone: ['user.phone', 'phone'], email: ['user.email', 'email'],
      message: ['message'], intent: ['listing.service_type', 'service_type'], listingRef: ['listing.id'],
      project: ['listing.project_name'], locality: ['listing.locality'], bhk: ['listing.bhk'], budget: ['listing.price'],
      city: ['listing.city'], receivedAt: ['created_at'],
    },
    intentMap: COMMON_INTENTS, verify: 'hmac', header: 'x-housing-signature', syndication: 'feed',
  },
  nobroker: {
    key: 'nobroker', name: 'NoBroker', sourceKey: 'nobroker',
    paths: {
      id: ['id', 'leadId'], name: ['customerName'], phone: ['customerPhone'], email: ['customerEmail'],
      message: ['note'], intent: ['leadType'], listingRef: ['propertyId'], project: ['society'],
      locality: ['locality'], bhk: ['bhkType'], budget: ['expectedRent', 'expectedPrice'], city: ['city'],
      receivedAt: ['createdOn'],
    },
    intentMap: { ...COMMON_INTENTS, owner: 'let_out' }, verify: 'token', header: 'x-api-key', syndication: 'copy',
  },
  squareyards: {
    key: 'squareyards', name: 'Square Yards', sourceKey: 'square_yards',
    paths: {
      id: ['LeadId', 'leadid'], name: ['Name'], phone: ['MobileNo', 'Mobile'], email: ['EmailId', 'Email'],
      message: ['Remarks'], intent: ['Requirement'], project: ['ProjectName'], locality: ['Location'],
      budget: ['Budget'], city: ['City'], receivedAt: ['LeadDate'],
    },
    intentMap: COMMON_INTENTS, verify: 'token', header: 'x-api-key', syndication: 'copy',
  },
  makaan: {
    key: 'makaan', name: 'Makaan', sourceKey: 'makaan',
    paths: {
      id: ['enquiryId', 'id'], name: ['name'], phone: ['phone'], email: ['email'], message: ['message'],
      intent: ['listingCategory'], listingRef: ['listingId'], project: ['projectName'], locality: ['localityName'],
      bhk: ['bedrooms'], budget: ['price'], city: ['cityName'],
    },
    intentMap: { ...COMMON_INTENTS, primary: 'buy' }, verify: 'token', header: 'x-api-key', syndication: 'copy',
  },
  commonfloor: {
    key: 'commonfloor', name: 'CommonFloor', sourceKey: 'commonfloor',
    paths: {
      id: ['lead_id'], name: ['contact_name'], phone: ['contact_mobile'], email: ['contact_email'],
      message: ['requirement'], intent: ['intent'], project: ['project'], locality: ['area'], city: ['city'],
    },
    intentMap: COMMON_INTENTS, verify: 'token', header: 'x-api-key', syndication: 'copy',
  },
  sulekha: {
    key: 'sulekha', name: 'Sulekha', sourceKey: 'sulekha',
    paths: {
      id: ['LeadID'], name: ['CustomerName'], phone: ['CustomerMobile'], email: ['CustomerEmail'],
      message: ['Requirement'], intent: ['Need'], locality: ['Area'], city: ['City'], budget: ['Budget'],
    },
    intentMap: COMMON_INTENTS, verify: 'token', header: 'x-api-key', syndication: 'copy',
  },
  quikr: {
    key: 'quikr', name: 'Quikr Homes', sourceKey: 'quikr',
    paths: {
      id: ['adReplyId', 'id'], name: ['replierName'], phone: ['replierMobile'], email: ['replierEmail'],
      message: ['replyText'], intent: ['adType'], listingRef: ['adId'], locality: ['locality'], city: ['city'],
    },
    intentMap: { ...COMMON_INTENTS, offer: 'buy', want: 'buy' }, verify: 'token', header: 'x-api-key', syndication: 'copy',
  },
};

export const PORTAL_KEYS = Object.keys(PORTAL_SPECS) as PortalKey[];

export function isPortalKey(v: string): v is PortalKey {
  return v in PORTAL_SPECS;
}
