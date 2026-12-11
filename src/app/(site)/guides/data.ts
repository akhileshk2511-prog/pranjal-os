// Guide drafts. Each guide awaits client approval before it is presented as Pranjal's practice.

export interface Guide {
  slug: string;
  title: string;
  summary: string;
  audience: 'Tenants and owners' | 'Buyers' | 'Owners';
  status: 'draft_for_client_approval' | 'published';
  updated: string;
  steps?: { name: string; text: string }[];
  sections: { heading: string; paragraphs: string[]; bullets?: string[] }[];
  faqs: { q: string; a: string }[];
}

export const GUIDES: Guide[] = [
  {
    slug: 'how-we-handle-deposits',
    title: 'How we handle security deposits',
    summary: 'What happens to a rental security deposit from agreement to refund, and how both tenant and owner are protected.',
    audience: 'Tenants and owners',
    status: 'draft_for_client_approval',
    updated: '2026-12-11',
    steps: [
      { name: 'Write it into the agreement', text: 'The deposit amount, how it is paid, what it covers and when it is refunded are written into the leave and licence agreement before anyone pays.' },
      { name: 'Pay traceably and get a receipt', text: 'The deposit is paid by bank transfer or cheque to the owner, never in cash to an agent, and the owner gives a dated receipt.' },
      { name: 'Record the condition at move-in', text: 'We walk through the flat with both sides and record fittings, appliances and condition with dated photos in an inventory checklist that both sign.' },
      { name: 'Check again at move-out', text: 'At handover we repeat the same checklist against the move-in record, with photos, and note keys, meter readings and pending bills.' },
      { name: 'Agree deductions in writing', text: 'Any deduction is listed item by item against the checklist and agreed in writing. Normal wear and tear is not a deduction.' },
      { name: 'Refund on the agreed date', text: 'The balance is refunded on the date set in the agreement, against the keys, and both sides confirm it is settled.' },
    ],
    sections: [
      {
        heading: 'Why deposits cause disputes',
        paragraphs: ['Most deposit disputes come from missing records: no written terms, no move-in record, or deductions decided after the tenant has left. Each step below closes one of those gaps.'],
      },
      {
        heading: 'Register the agreement',
        paragraphs: ['In Maharashtra, leave and licence agreements must be registered (Maharashtra Rent Control Act, 1999, section 55). A registered agreement is your strongest record of the deposit terms. Our stamp duty calculator does not cover leave and licence registration charges, which are worked out separately.'],
      },
      {
        heading: 'What we keep on record',
        paragraphs: ['[For client approval: describe the records Pranjal keeps for each lease, for example the agreement copy, deposit receipt, signed inventory checklist with photos, and the final settlement note.]'],
      },
    ],
    faqs: [
      { q: 'Can the owner keep the deposit for normal wear and tear?', a: 'Normal wear and tear from living in a home is not usually a valid deduction. Deductions should be for damage beyond that, unpaid bills or rent, and should be agreed against the move-in record. Check the terms of your own agreement.' },
      { q: 'Should I pay the deposit in cash?', a: 'No. Pay by bank transfer or cheque to the owner and get a receipt, so there is a clear record.' },
      { q: 'Is this legal advice?', a: 'No. This guide explains good practice in general terms. For a dispute, speak to a lawyer.' },
    ],
  },
];
