// Starter layouts for new pages. Copy is placeholder for the editor to replace; no claims about the firm.
import { defaultProps, newBlockId, type Block, type BlockType } from '../blocks/registry';

const b = (type: BlockType, props: Record<string, unknown> = {}): Block => ({ id: newBlockId(), type, props: { ...defaultProps(type), ...props } });

export function templateBlocks(template: 'blank' | 'landing' | 'campaign', title: string): Block[] {
  if (template === 'blank') return [b('hero', { heading: title })];
  if (template === 'campaign') {
    return [
      b('hero', { heading: title, subheading: 'Replace this line with the offer in one sentence.', ctaLabel: 'Enquire now', ctaHref: '#form-contact', tone: 'brand' }),
      b('listing_grid', { heading: 'Homes for this campaign', source: 'featured', limit: 6 }),
      b('form', { formKey: 'contact', heading: 'Tell us what you need' }),
    ];
  }
  return [
    b('hero', { heading: title, subheading: 'Replace this line with what the visitor gets from this page.', ctaLabel: 'See listings', ctaHref: '/rent' }),
    b('text', { heading: 'Why this page', body: 'Write two or three short paragraphs here.' }),
    b('listing_grid', { heading: 'Latest listings', source: 'rent', limit: 6, viewAllHref: '/rent' }),
    b('faq', { heading: 'Questions', items: [{ q: 'Replace with a real question', a: 'Replace with the answer.' }] }),
    b('form', { formKey: 'contact', heading: 'Talk to us' }),
  ];
}
