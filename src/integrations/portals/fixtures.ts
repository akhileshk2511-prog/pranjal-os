// Clearly fake sample payloads per portal, used by unit tests and the Integrations Playground.
// Phone numbers use the +91 90000 6XXXX test range and emails use example.com.
import type { PortalKey } from './types';

export interface FakePerson {
  name: string;
  phone10: string;
  email: string;
}

const FIRST = ['Aarav', 'Diya', 'Kabir', 'Meera', 'Rohan', 'Isha', 'Vivaan', 'Anaya', 'Arjun', 'Sara'];
const LAST = ['Testlead', 'Sampleton', 'Demowala', 'Fakeshah', 'Mockrao'];

export function fakePerson(seed: number = Date.now()): FakePerson {
  const n = Math.abs(seed);
  const first = FIRST[n % FIRST.length]!;
  const last = LAST[Math.floor(n / 10) % LAST.length]!;
  const tail = String(n % 10000).padStart(4, '0');
  return { name: `${first} ${last}`, phone10: `900006${tail}`, email: `${first.toLowerCase()}.${tail}@example.com` };
}

export interface FixtureOpts {
  id: string;
  person: FakePerson;
  intent?: 'buy' | 'rent';
  locality?: string;
  listingRef?: string;
}

export function portalFixture(portal: PortalKey, o: FixtureOpts): Record<string, unknown> {
  const rent = (o.intent ?? 'rent') === 'rent';
  const loc = o.locality ?? 'Lokhandwala';
  const p = o.person;
  switch (portal) {
    case '99acres':
      return { QueryID: o.id, SenderName: p.name, Mobile: `+91-${p.phone10}`, Email: p.email, Message: `Interested in 2 BHK in ${loc}. Please call. (sample)`, QueryType: rent ? 'Rent' : 'Buy', PropertyID: o.listingRef ?? 'A99-SAMPLE-1', Locality: loc, City: 'Mumbai', Bedrooms: '2', Price: rent ? '85000' : '2.4 Cr', QueryDate: new Date().toISOString() };
    case 'magicbricks':
      return { leadId: o.id, name: p.name, mobile: p.phone10, email: p.email, comments: 'Looking for a semi furnished flat (sample)', intent: rent ? 'RENT' : 'SALE', propertyId: o.listingRef ?? 'MB-SAMPLE-9', locality: loc, city: 'Mumbai', bhk: '2', price: rent ? '90000' : '25000000' };
    case 'housing':
      return { lead_id: o.id, user: { name: p.name, phone: `91${p.phone10}`, email: p.email }, listing: { id: o.listingRef ?? 'HSG-SAMPLE-4', service_type: rent ? 'rent' : 'buy', locality: loc, city: 'Mumbai', bhk: '2 BHK', price: rent ? 80000 : 21000000 }, message: 'Is this available? (sample)', created_at: new Date().toISOString() };
    case 'nobroker':
      return { id: o.id, customerName: p.name, customerPhone: p.phone10, customerEmail: p.email, leadType: rent ? 'TENANT' : 'BUYER', propertyId: o.listingRef ?? 'NB-SAMPLE-2', society: 'Sample Heights', locality: loc, city: 'Mumbai', bhkType: 'BHK2', expectedRent: rent ? 75000 : undefined, note: 'Family of 3 (sample)' };
    case 'squareyards':
      return { LeadId: o.id, Name: p.name, MobileNo: p.phone10, EmailId: p.email, ProjectName: 'Sample Residences', Requirement: rent ? 'Rent' : 'Buy', Location: loc, City: 'Mumbai', Budget: rent ? '1 Lac' : '3 Cr', Remarks: 'Site visit this weekend (sample)' };
    case 'makaan':
      return { enquiryId: o.id, name: p.name, phone: p.phone10, email: p.email, message: 'Please share details (sample)', listingCategory: rent ? 'Rental' : 'Resale', listingId: o.listingRef ?? 'MK-SAMPLE-7', localityName: loc, cityName: 'Mumbai', bedrooms: 2 };
    case 'commonfloor':
      return { lead_id: o.id, contact_name: p.name, contact_mobile: p.phone10, contact_email: p.email, requirement: '2 BHK near metro (sample)', intent: rent ? 'rent' : 'buy', area: loc, city: 'Mumbai' };
    case 'sulekha':
      return { LeadID: o.id, CustomerName: p.name, CustomerMobile: p.phone10, CustomerEmail: p.email, Requirement: 'Flat on rent (sample)', Need: rent ? 'Rent' : 'Buy', Area: loc, City: 'Mumbai', Budget: rent ? '70000 to 90000' : '2 Cr' };
    case 'quikr':
      return { adReplyId: o.id, replierName: p.name, replierMobile: p.phone10, replierEmail: p.email, replyText: 'Still available? (sample)', adType: rent ? 'rent' : 'sale', adId: o.listingRef ?? 'QK-SAMPLE-3', locality: loc, city: 'Mumbai' };
  }
}
