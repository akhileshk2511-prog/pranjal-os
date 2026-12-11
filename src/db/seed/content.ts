// Area guide content for the public website (M3). Neutral, factual guides with no invented statistics:
// unknown numbers stay as bracketed placeholders for Pranjal to fill in through the CMS (M12).
// Infrastructure facts checked on 11 Dec 2026 against public reporting:
//   Metro Line 1 (Versova to Ghatkopar) and Line 2A (Dahisar East to D.N. Nagar) are operational.
//   Metro Line 6 (Swami Samarth Nagar, Andheri West to Vikhroli, about 15.3 km) is under construction;
//   MMRDA targeted the second half of 2026 (Construction World, 27 Jan 2026).
//   The Versova to Bandra Sea Link is under construction; completion date not confirmed here.
// Re-runnable: replaces the org's area guides without touching any other table.
import { and, eq, inArray } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';

type SeedDb = PostgresJsDatabase<typeof schema>;

interface Section {
  key: string;
  heading: string;
  paragraphs: string[];
  bullets?: string[];
  toVerify?: boolean;
}

interface GuideSeed {
  slug: string;
  title: string;
  intro: string;
  sections: Section[];
  faqs: { q: string; a: string }[];
}

const METRO_NOTE =
  'Metro Line 1 (Versova to Ghatkopar) and Metro Line 2A (Dahisar East to D.N. Nagar) are operational. Metro Line 6, from Swami Samarth Nagar in Lokhandwala to Vikhroli, is under construction; MMRDA had targeted the second half of 2026 (reported January 2026). Check the current status before planning around it.';
const SEA_LINK_NOTE =
  'The Versova to Bandra Sea Link is under construction. Once open it is expected to shorten the drive between the western suburbs and Bandra; the completion date is [to confirm].';
const CHECKS = [
  'Ask for the RERA carpet area in writing, not only built-up or super built-up.',
  'Check the occupancy certificate (OC) status of the building before you buy or rent.',
  'For rentals, agree the deposit amount, refund timeline and deductions in the leave and licence agreement.',
  'Visit at peak hours to judge traffic and noise on your street.',
];

function schoolsSection(): Section {
  return {
    key: 'schools',
    heading: 'Schools and hospitals',
    paragraphs: ['Our team is compiling a verified list of schools, hospitals and clinics near this area. Ask us for the current list for your street.'],
    bullets: ['[School names to verify]', '[Hospital and clinic names to verify]'],
    toVerify: true,
  };
}

const GUIDES: GuideSeed[] = [
  {
    slug: 'lokhandwala',
    title: 'Lokhandwala, Andheri West: area guide',
    intro:
      'Lokhandwala is a residential and shopping neighbourhood in Andheri West, known for its market street, gardens and mix of older societies and newer towers. It is one of the most searched rental areas in the western suburbs.',
    sections: [
      { key: 'overview', heading: 'Overview', paragraphs: [
        'Lokhandwala Complex sits between Andheri Link Road, JP Road and the Oshiwara and Versova stretches. Housing ranges from mid-rise co-operative societies to high-rise towers.',
        'Daily needs, restaurants, gyms and clinics are within walking distance for most buildings, which is a big reason families and working professionals choose it.',
      ] },
      { key: 'good', heading: 'What residents like and what could be better', paragraphs: [], bullets: [
        'Good: walkable market, cafes and gyms close by.',
        'Good: wide choice of 1, 2 and 3 BHK homes for rent and sale.',
        'Could be better: traffic on Link Road and the back road at peak hours.',
        'Could be better: parking is tight in older societies.',
      ] },
      { key: 'connectivity', heading: 'Connectivity', paragraphs: [METRO_NOTE, SEA_LINK_NOTE, 'Andheri railway station on the Western line and the Western Express Highway are a short drive away; travel time depends heavily on traffic.'] },
      schoolsSection(),
      { key: 'checks', heading: 'Before you decide', paragraphs: [], bullets: CHECKS },
    ],
    faqs: [
      { q: 'Is there a metro station near Lokhandwala?', a: 'Metro Line 1 stations such as Versova and D.N. Nagar are nearby, and Metro Line 6 is planned to start at Swami Samarth Nagar in Lokhandwala. Check the current opening status before you plan around it.' },
      { q: 'What does a 2 BHK rent for in Lokhandwala?', a: 'See the live rent band on this page. It is calculated from homes Pranjal Properties currently has on the market here, by BHK.' },
      { q: 'Does Pranjal Properties help with rentals in Lokhandwala?', a: 'Yes. Our office is on Veera Desai Road and we handle rentals, resale and leases across Andheri West.' },
    ],
  },
  {
    slug: 'oshiwara',
    title: 'Oshiwara, Andheri West: area guide',
    intro: 'Oshiwara lies to the north of Lokhandwala, along the Link Road and New Link Road corridor, with a mix of residential towers and commercial buildings.',
    sections: [
      { key: 'overview', heading: 'Overview', paragraphs: [
        'Oshiwara has seen many newer residential towers alongside established societies. It also has offices and studios, which brings both convenience and weekday traffic.',
      ] },
      { key: 'good', heading: 'What residents like and what could be better', paragraphs: [], bullets: [
        'Good: newer buildings with amenities such as gyms and clubhouses.',
        'Good: close to Lokhandwala market and Goregaon West.',
        'Could be better: congestion on New Link Road at peak hours.',
      ] },
      { key: 'connectivity', heading: 'Connectivity', paragraphs: ['Metro Line 2A runs along New Link Road with stations nearby. ' + METRO_NOTE, 'Jogeshwari and Andheri stations on the Western line are a short drive away.'] },
      schoolsSection(),
      { key: 'checks', heading: 'Before you decide', paragraphs: [], bullets: CHECKS },
    ],
    faqs: [
      { q: 'Is Oshiwara good for families?', a: 'Many families live in Oshiwara for its newer buildings and nearby markets. Visit at different times of day to judge traffic on your street.' },
      { q: 'Which metro line serves Oshiwara?', a: 'Metro Line 2A runs along New Link Road through the area. Ask us which station is closest to a specific building.' },
    ],
  },
  {
    slug: 'versova',
    title: 'Versova, Andheri West: area guide',
    intro: 'Versova is the coastal end of Andheri West, with the Versova beach, the fishing village and the western terminus of Metro Line 1.',
    sections: [
      { key: 'overview', heading: 'Overview', paragraphs: [
        'Versova combines sea-facing buildings, older bungalows and mid-rise societies. Yari Road and Seven Bungalows are close by.',
      ] },
      { key: 'good', heading: 'What residents like and what could be better', paragraphs: [], bullets: [
        'Good: Metro Line 1 starts here.',
        'Good: sea breeze and views from some buildings.',
        'Could be better: some lanes are narrow and parking is limited.',
      ] },
      { key: 'connectivity', heading: 'Connectivity', paragraphs: [METRO_NOTE, SEA_LINK_NOTE] },
      schoolsSection(),
      { key: 'checks', heading: 'Before you decide', paragraphs: [], bullets: [...CHECKS, 'For sea-facing homes, ask about maintenance for salt air and monsoon leakage.'] },
    ],
    faqs: [
      { q: 'Is Versova on the metro?', a: 'Yes. Versova is the western terminus of Metro Line 1, which runs to Ghatkopar.' },
      { q: 'Will the Versova to Bandra Sea Link change commute times?', a: 'It is under construction and is expected to shorten drives towards Bandra once open. The completion date is not confirmed.' },
    ],
  },
  {
    slug: 'four-bungalows',
    title: 'Four Bungalows, Andheri West: area guide',
    intro: 'Four Bungalows is a settled residential pocket of Andheri West between Versova and D.N. Nagar, with societies, schools and markets close together.',
    sections: [
      { key: 'overview', heading: 'Overview', paragraphs: ['Four Bungalows has many established co-operative societies and a steady rental market. It is close to the Versova and D.N. Nagar metro stations.'] },
      { key: 'good', heading: 'What residents like and what could be better', paragraphs: [], bullets: [
        'Good: established neighbourhood with daily needs nearby.',
        'Good: close to Metro Line 1.',
        'Could be better: older buildings may need repairs, so check society maintenance history.',
      ] },
      { key: 'connectivity', heading: 'Connectivity', paragraphs: [METRO_NOTE] },
      schoolsSection(),
      { key: 'checks', heading: 'Before you decide', paragraphs: [], bullets: CHECKS },
    ],
    faqs: [
      { q: 'Is Four Bungalows close to the metro?', a: 'Yes. D.N. Nagar and Versova stations on Metro Line 1 are nearby.' },
      { q: 'Are there many older buildings in Four Bungalows?', a: 'Yes, many societies here are older. Ask for the OC status and recent structural audit before you decide.' },
    ],
  },
  {
    slug: 'veera-desai-road',
    title: 'Veera Desai Road, Andheri West: area guide',
    intro: 'Veera Desai Road connects Andheri West to Oshiwara and Jogeshwari, with residential towers, offices, studios and the Pranjal Properties office.',
    sections: [
      { key: 'overview', heading: 'Overview', paragraphs: [
        'The road has a mix of residential buildings, industrial estates converted to offices, and media studios, which makes it popular for both homes and commercial leases.',
        'Pranjal Properties has its office here, at Evershine Park, Prathamesh Complex.',
      ] },
      { key: 'good', heading: 'What residents like and what could be better', paragraphs: [], bullets: [
        'Good: offices and studios close to home.',
        'Good: choice of residential and commercial space.',
        'Could be better: heavy traffic at peak hours.',
      ] },
      { key: 'connectivity', heading: 'Connectivity', paragraphs: [METRO_NOTE, 'Andheri station and the Western Express Highway are a short drive away.'] },
      schoolsSection(),
      { key: 'checks', heading: 'Before you decide', paragraphs: [], bullets: [...CHECKS, 'For commercial space, check the permitted use, power load and parking in the agreement.'] },
    ],
    faqs: [
      { q: 'Can I find office space on Veera Desai Road?', a: 'Yes. The road has offices and studios, and we handle commercial leases here. See the commercial listings on this page.' },
      { q: 'Where is the Pranjal Properties office?', a: 'Shop 4, Aster, Evershine Park, Prathamesh Complex, Veera Desai Road, Andheri West, Mumbai 400053.' },
    ],
  },
  {
    slug: 'juhu',
    title: 'Juhu: area guide',
    intro: 'Juhu is a premium coastal neighbourhood south of Andheri West, known for Juhu Beach, bungalows and sea-facing apartments.',
    sections: [
      { key: 'overview', heading: 'Overview', paragraphs: ['Juhu has a mix of independent bungalows, older societies and luxury apartments. Homes here are among the most expensive in the western suburbs.'] },
      { key: 'good', heading: 'What residents like and what could be better', paragraphs: [], bullets: [
        'Good: beach, restaurants and quieter lanes in parts.',
        'Good: close to the airport and Santacruz.',
        'Could be better: prices and rents are high; inventory moves slowly.',
      ] },
      { key: 'connectivity', heading: 'Connectivity', paragraphs: ['Vile Parle and Santacruz stations on the Western line, the airport and the Western Express Highway are nearby. ' + SEA_LINK_NOTE] },
      schoolsSection(),
      { key: 'checks', heading: 'Before you decide', paragraphs: [], bullets: CHECKS },
    ],
    faqs: [
      { q: 'Does Pranjal Properties work in Juhu?', a: 'Yes. Along with Andheri West we handle homes in Juhu, Santacruz, Jogeshwari West, Goregaon West and Kandivali West.' },
      { q: 'How far is Juhu from the airport?', a: 'The domestic and international terminals are a short drive away; travel time depends on traffic.' },
    ],
  },
];

export async function seedContent(db: SeedDb, orgId: string): Promise<{ areaGuides: number }> {
  const mms = await db
    .select({ id: schema.microMarkets.id, slug: schema.microMarkets.slug })
    .from(schema.microMarkets)
    .where(and(eq(schema.microMarkets.organisationId, orgId), inArray(schema.microMarkets.slug, GUIDES.map((g) => g.slug))));
  const bySlug = new Map(mms.map((m) => [m.slug, m.id]));
  await db.delete(schema.areaGuides).where(eq(schema.areaGuides.organisationId, orgId));
  const now = new Date('2026-12-11T00:00:00Z');
  const rows = GUIDES.filter((g) => bySlug.has(g.slug)).map((g) => ({
    organisationId: orgId,
    microMarketId: bySlug.get(g.slug)!,
    slug: g.slug,
    title: g.title,
    locale: 'en',
    intro: g.intro,
    sections: g.sections as unknown as { key: string; heading: string; body: Record<string, unknown> }[],
    faqs: g.faqs,
    status: 'published' as const,
    publishedAt: now,
    lastReviewedAt: now,
    seo: { title: `${g.title.replace(': area guide', '')} area guide: rents, prices, metro`, description: g.intro.slice(0, 155) },
  }));
  if (rows.length) await db.insert(schema.areaGuides).values(rows);
  return { areaGuides: rows.length };
}
