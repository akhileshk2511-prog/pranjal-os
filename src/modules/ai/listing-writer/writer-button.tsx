'use client';
// "Write with AI" in the listing form. English copy can go straight into the title, description and highlights;
// Hindi and Marathi copy is shown to copy into the website's language pages or a WhatsApp message.
import * as React from 'react';
import { toast } from 'sonner';
import { Copy, Sparkles } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { LANG_LABEL, LISTING_LANGS, type ListingCopy, type ListingLang } from './logic';
import { markListingCopyUsed, writeListingCopy } from './actions';

export function ListingWriterButton({ listingId, onUse }: { listingId: string | null; onUse: (c: ListingCopy) => void }) {
  const [lang, setLang] = React.useState<ListingLang>('en');
  const [busy, setBusy] = React.useState(false);
  const [draft, setDraft] = React.useState<{ id: string; copy: ListingCopy; lang: ListingLang; provider: string } | null>(null);

  const run = async () => {
    if (!listingId) return void toast.error('Save the listing first, then ask for copy');
    setBusy(true);
    const r = await writeListingCopy({ listingId, lang });
    setBusy(false);
    if (!r.ok) return void toast.error(r.error);
    setDraft(r.data);
  };
  const use = async () => {
    if (!draft) return;
    onUse(draft.copy);
    await markListingCopyUsed({ id: draft.id, edited: false });
    setDraft(null);
    toast.success('AI copy added. Check it before publishing.');
  };
  const copyAll = async () => {
    if (!draft) return;
    await navigator.clipboard.writeText(`${draft.copy.title}\n\n${draft.copy.description}\n\n${draft.copy.highlights.map((h) => `- ${h}`).join('\n')}`).catch(() => {});
    toast.success('Copied');
  };

  return (
    <div className="mt-3 rounded-md border border-dashed border-neutral-200 p-3" data-testid="listing-writer">
      <div className="flex flex-wrap items-center gap-2">
        <select
          aria-label="Language for AI copy"
          className="h-8 rounded-md border border-neutral-200 bg-surface px-2 text-sm"
          value={lang}
          onChange={(e) => setLang(e.target.value as ListingLang)}
        >
          {LISTING_LANGS.map((l) => (
            <option key={l} value={l}>
              {LANG_LABEL[l]}
            </option>
          ))}
        </select>
        <Button type="button" size="sm" variant="secondary" onClick={() => void run()} disabled={busy} data-testid="listing-writer-run">
          <Sparkles /> {busy ? 'Writing' : 'Write with AI'}
        </Button>
        <span className="text-xs text-fg-muted">Uses only the facts on this listing and checks fair-housing rules.</span>
      </div>
      {draft ? (
        <div className="mt-3 space-y-2 text-sm" data-testid="listing-writer-draft" lang={draft.lang}>
          <p className="font-semibold">{draft.copy.title}</p>
          <p className="whitespace-pre-line">{draft.copy.description}</p>
          <ul className="flex flex-wrap gap-1">
            {draft.copy.highlights.map((h) => (
              <li key={h} className="rounded bg-neutral-50 px-1.5 py-0.5 text-xs">{h}</li>
            ))}
          </ul>
          <div className="flex flex-wrap gap-2">
            {draft.lang === 'en' ? (
              <Button type="button" size="sm" onClick={() => void use()} data-testid="listing-writer-use">Use this copy</Button>
            ) : null}
            <Button type="button" size="sm" variant="ghost" onClick={() => void copyAll()}>
              <Copy /> Copy
            </Button>
            <Button type="button" size="sm" variant="ghost" onClick={() => setDraft(null)}>Discard</Button>
          </div>
          {draft.provider === 'mock' ? <p className="text-xs text-fg-muted">Offline AI (test mode)</p> : null}
        </div>
      ) : null}
    </div>
  );
}
