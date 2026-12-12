'use client';
// "Book visit" from a listing: pick one of the leads matched to it, then the usual booking dialog with this
// listing preselected.
import * as React from 'react';
import { useQuery } from '@tanstack/react-query';
import { CalendarPlus } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Skeleton } from '@/components/ui/skeleton';
import { fetchListingVisitLeads } from '../actions';
import { BookVisitDialog } from './book-visit-dialog';

export function ListingBookVisit({ listingId, listingCode }: { listingId: string; listingCode: string }) {
  const [open, setOpen] = React.useState(false);
  const [leadId, setLeadId] = React.useState<string | null>(null);
  const q = useQuery({ queryKey: ['visits', 'listing-leads', listingId], queryFn: () => fetchListingVisitLeads(listingId), enabled: open, staleTime: 30_000 });
  return (
    <>
      <Button size="sm" variant="secondary" onClick={() => setOpen(true)} data-testid="listing-book-visit">
        <CalendarPlus aria-hidden /> Book visit
      </Button>
      <Dialog open={open} onOpenChange={setOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>Book a visit to {listingCode}</DialogTitle>
            <DialogDescription>Pick a matched lead. Their free slots come next.</DialogDescription>
          </DialogHeader>
          {q.isLoading ? (
            <div className="space-y-2"><Skeleton className="h-10 w-full" /><Skeleton className="h-10 w-full" /></div>
          ) : !q.data?.length ? (
            <p className="text-sm text-fg-muted">No open leads match this listing yet. Book from the lead record instead.</p>
          ) : (
            <ul className="max-h-72 space-y-1 overflow-auto">
              {q.data.map((l) => (
                <li key={l.id}>
                  <button
                    type="button"
                    onClick={() => { setOpen(false); setLeadId(l.id); }}
                    className="flex w-full items-center justify-between rounded-md border border-neutral-200 px-3 py-2 text-left text-sm hover:border-brand-300 hover:bg-brand-50/40"
                  >
                    <span className="min-w-0"><span className="block truncate">{l.name}</span><span className="text-xs text-fg-muted">{l.code}</span></span>
                    {l.score != null && <span className="text-xs tabular-nums text-fg-muted">{l.score}% match</span>}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </DialogContent>
      </Dialog>
      {leadId && <BookVisitDialog leadId={leadId} listingId={listingId} open={!!leadId} onOpenChange={(o) => !o && setLeadId(null)} />}
    </>
  );
}
