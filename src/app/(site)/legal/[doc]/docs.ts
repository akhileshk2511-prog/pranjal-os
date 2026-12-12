// Legal page drafts. DPDP-aware but NOT reviewed by a lawyer: every page carries a "draft, needs legal review" note.
// Placeholders in [brackets] must be filled by Pranjal before go-live.

export interface LegalDoc {
  slug: string;
  title: string;
  description: string;
  noindex?: boolean;
  sections: { heading: string; paragraphs: string[]; bullets?: string[] }[];
}

const CONTROLLER = 'Pranjal Properties ([legal entity name to confirm]), Shop 4, Aster, Evershine Park, Prathamesh Complex, Veera Desai Road, Andheri West, Mumbai 400053';
const GRIEVANCE = 'Grievance officer: [name to confirm], [email to confirm]. We aim to respond within [number] days.';

export const LEGAL_DOCS: LegalDoc[] = [
  {
    slug: 'privacy',
    title: 'Privacy notice',
    description: 'How Pranjal Properties collects, uses and protects your personal data.',
    sections: [
      { heading: 'Who we are', paragraphs: [`The data fiduciary for this website is ${CONTROLLER}.`] },
      {
        heading: 'What we collect',
        paragraphs: ['We collect only what you give us or what is needed to answer your request.'],
        bullets: [
          'Contact details you enter in a form: name, mobile number, email.',
          'Your property requirement or the details of a property you want to sell or rent out.',
          'Basic technical data such as pages visited and the campaign that brought you here, only if you accept analytics cookies.',
        ],
      },
      {
        heading: 'Why we use it',
        paragraphs: ['We use your data to respond to your enquiry, arrange site visits, share matching properties and keep records the law requires.'],
        bullets: [
          'To contact you about your request by call, WhatsApp, SMS or email, based on your consent.',
          'To send you new matching properties, only if you opt in. You can opt out at any time.',
          'To meet legal duties, for example records linked to agreements and registration.',
        ],
      },
      { heading: 'Who we share it with', paragraphs: ['We share your details only as needed for your request: with property owners, developers or co-brokers involved in a deal you ask about, and with service providers who host our systems under contract. We do not sell your data.'] },
      { heading: 'How long we keep it', paragraphs: ['We keep enquiry data for [period to confirm] after our last contact, unless the law needs us to keep it longer. Then we delete or anonymise it.'] },
      {
        heading: 'Your rights',
        paragraphs: ['Under the Digital Personal Data Protection Act, 2023 you can:'],
        bullets: ['Ask what data we hold about you and how we use it.', 'Ask us to correct, complete or update it.', 'Withdraw consent and ask us to erase it, where the law allows.', 'Nominate someone to exercise your rights if you cannot.', 'Raise a grievance with us, and then with the Data Protection Board of India.'],
      },
      { heading: 'Contact', paragraphs: [GRIEVANCE] },
    ],
  },
  {
    slug: 'terms',
    title: 'Terms of use',
    description: 'Terms for using the Pranjal Properties website.',
    sections: [
      { heading: 'Listings', paragraphs: ['Listing details come from owners and developers. We check them where we can, but prices, areas and availability can change. Please confirm details with us and verify documents before you pay any amount.'] },
      { heading: 'Calculators and guides', paragraphs: ['Calculators and guides give estimates and general information only. They are not legal, tax or financial advice.'] },
      { heading: 'Brokerage', paragraphs: ['Brokerage terms are agreed in writing before a deal. [Standard brokerage terms to confirm.]'] },
      { heading: 'Acceptable use', paragraphs: ['Do not copy listings or photos, scrape the site, or submit false details.'] },
      { heading: 'Governing law', paragraphs: ['These terms are governed by the laws of India. Courts in Mumbai have jurisdiction. [To confirm with counsel.]'] },
    ],
  },
  {
    slug: 'dpdp-notice',
    title: 'Data protection notice (DPDP)',
    description: 'Notice under the Digital Personal Data Protection Act, 2023 for people who share their details with Pranjal Properties.',
    sections: [
      { heading: 'Notice', paragraphs: [`This notice is given by ${CONTROLLER} when we ask for your consent to process your personal data.`] },
      { heading: 'Data and purpose', paragraphs: ['We process your name, mobile number, email and property requirement to respond to your request and, if you opt in, to send you matching properties.'] },
      { heading: 'Withdrawing consent', paragraphs: ['You can withdraw consent at any time, as easily as you gave it: reply STOP on WhatsApp, use the unsubscribe link in an email, or write to the grievance officer. Withdrawal does not affect processing done before it.'] },
      { heading: 'Your rights and grievances', paragraphs: ['You can ask for a summary of your data, correction, completion, update or erasure, and nominate another person. ' + GRIEVANCE, 'If you are not satisfied with our response, you can complain to the Data Protection Board of India.'] },
    ],
  },
  {
    slug: 'grievance',
    title: 'Grievance officer and data requests',
    description: 'How to ask Pranjal Properties for your data, a correction or erasure, or raise a grievance.',
    sections: [
      { heading: 'Grievance officer', paragraphs: [GRIEVANCE, 'Office address: [to confirm].'] },
      { heading: 'What you can ask for', bullets: ['A summary of the personal data we hold about you.', 'Correction, completion or update of your data.', 'Erasure of your data, where no law requires us to keep it (for example tax and accounting records).', 'Withdrawal of consent for marketing messages or calls.'], paragraphs: ['Write to the grievance officer from the mobile number or email you gave us, so we can confirm it is you.'] },
      { heading: 'If you are not satisfied', paragraphs: ['You can complain to the Data Protection Board of India.'] },
    ],
  },
  {
    slug: 'cookies',
    title: 'Cookie policy',
    description: 'Which cookies the Pranjal Properties website uses and how to control them.',
    noindex: true,
    sections: [
      { heading: 'Essential cookies', paragraphs: ['Needed for the site to work, for example remembering your cookie choice and protecting forms from spam. These are always on.'] },
      { heading: 'Analytics and marketing cookies', paragraphs: ['Used only if you accept them in the cookie banner. They help us understand which pages are useful and which campaigns bring visitors. [List of tools to confirm before go-live.]'] },
      { heading: 'Changing your choice', paragraphs: ['You can change your choice at any time from the cookie settings link in the footer, or by clearing cookies in your browser.'] },
    ],
  },
];
