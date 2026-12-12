'use client';
import { useEffect, useRef, useState } from 'react';
import { formatINR } from '@/lib/format';
import { fetchListingOptions, fetchPartyOptions } from '../actions';

export const inputCls = 'h-9 w-full rounded-sm border border-border bg-surface px-3 text-ui text-fg max-md:h-11';

function useDebounced<T>(value: T, ms = 180): T {
  const [v, setV] = useState(value);
  useEffect(() => {
    const t = setTimeout(() => setV(value), ms);
    return () => clearTimeout(t);
  }, [value, ms]);
  return v;
}

export interface ListingOption {
  id: string;
  code: string;
  title: string;
  propertyId: string;
  rentPaise: number | null;
  depositPaise: number | null;
}

export function ListingPicker({ value, onChange }: { value: ListingOption | null; onChange: (v: ListingOption | null) => void }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<ListingOption[]>([]);
  const dq = useDebounced(q);
  const seq = useRef(0);
  useEffect(() => {
    if (!open) return;
    const n = ++seq.current;
    void fetchListingOptions(dq).then((r) => {
      if (n === seq.current) setOpts(r);
    });
  }, [dq, open]);
  if (value) {
    return (
      <div className="flex items-center justify-between gap-2 rounded-sm border border-border bg-surface px-3 py-2 text-ui" data-testid="picked-listing">
        <span className="truncate"><span className="font-medium">{value.code}</span> {value.title}</span>
        <button type="button" className="text-ui-sm text-fg-muted hover:text-fg" onClick={() => onChange(null)}>Change</button>
      </div>
    );
  }
  return (
    <div className="relative">
      <input
        className={inputCls}
        placeholder="Search rental listings by code or title"
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-label="Listing"
        data-testid="listing-search"
      />
      {open && opts.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-sm border border-border bg-surface shadow-md" role="listbox">
          {opts.map((o) => (
            <li key={o.id}>
              <button type="button" role="option" aria-selected={false} className="flex w-full justify-between gap-2 px-3 py-2 text-left text-ui hover:bg-neutral-50" onMouseDown={(e) => e.preventDefault()} onClick={() => { onChange(o); setOpen(false); }}>
                <span className="truncate"><span className="font-medium">{o.code}</span> {o.title}</span>
                {o.rentPaise ? <span className="tnum text-fg-muted">{formatINR(o.rentPaise)}</span> : null}
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

export interface ContactOption {
  id: string;
  name: string;
  phoneMasked: string | null;
  isOwner: boolean;
}

export function ContactPicker({ label, propertyId, onPick, exclude, testId }: { label: string; propertyId?: string; onPick: (c: ContactOption) => void; exclude: string[]; testId: string }) {
  const [q, setQ] = useState('');
  const [open, setOpen] = useState(false);
  const [opts, setOpts] = useState<ContactOption[]>([]);
  const dq = useDebounced(q);
  const seq = useRef(0);
  useEffect(() => {
    if (!open) return;
    const n = ++seq.current;
    void fetchPartyOptions(dq, propertyId).then((r) => {
      if (n === seq.current) setOpts(r);
    });
  }, [dq, open, propertyId]);
  const shown = opts.filter((o) => !exclude.includes(o.id));
  return (
    <div className="relative">
      <input
        className={inputCls}
        placeholder={label}
        value={q}
        onChange={(e) => setQ(e.target.value)}
        onFocus={() => setOpen(true)}
        onBlur={() => setTimeout(() => setOpen(false), 150)}
        aria-label={label}
        data-testid={testId}
      />
      {open && shown.length > 0 && (
        <ul className="absolute z-20 mt-1 max-h-72 w-full overflow-y-auto rounded-sm border border-border bg-surface shadow-md" role="listbox">
          {shown.map((o) => (
            <li key={o.id}>
              <button type="button" role="option" aria-selected={false} className="flex w-full justify-between gap-2 px-3 py-2 text-left text-ui hover:bg-neutral-50" onMouseDown={(e) => e.preventDefault()} onClick={() => { onPick(o); setQ(''); setOpen(false); }}>
                <span className="truncate">{o.name}{o.isOwner ? <span className="ml-2 text-caption text-success-text">Owner of this property</span> : null}</span>
                <span className="tnum text-caption text-fg-muted">{o.phoneMasked}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
