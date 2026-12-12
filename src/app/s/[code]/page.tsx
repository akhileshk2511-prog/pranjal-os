// Shared listing page (/s/Ab12Cd34Ef). Lean on purpose: one listing, its photos and a way to reply.
// Opens and photo views are reported by the client beacon so link-preview bots never count as opens.
import type { Metadata } from 'next';
import Image from 'next/image';
import { notFound } from 'next/navigation';
import { Suspense } from 'react';
import { MessageCircle, Phone } from 'lucide-react';
import { formatBhk, formatFloor } from '@/lib/format';
import { ShareBeacon, TrackedCta } from '@/modules/shares/components/share-beacon';
import { getSharedListing } from '@/modules/shares/track';

export const metadata: Metadata = {
  title: 'Shared with you',
  robots: { index: false, follow: false },
  referrer: 'no-referrer',
};

const FURNISHING: Record<string, string> = {
  unfurnished: 'Unfurnished', semi_furnished: 'Semi furnished', fully_furnished: 'Fully furnished',
  bare_shell: 'Bare shell', warm_shell: 'Warm shell', plug_and_play: 'Plug and play',
};

async function Shared({ params }: { params: Promise<{ code: string }> }) {
  const { code } = await params;
  const v = await getSharedListing(code);
  if (!v) notFound();
  const l = v.listing;
  const gone = l.status === 'sold' || l.status === 'rented' || l.status === 'off_market' || l.status === 'expired';
  const wa = v.agentPhone ? `https://wa.me/${v.agentPhone.replace(/\D/g, '')}?text=${encodeURIComponent(`Hi, about ${l.code} (${l.summary}): `)}` : null;
  const facts = [
    l.bhk != null ? formatBhk(l.bhk) : null,
    l.carpetSqft != null ? `${Math.round(l.carpetSqft).toLocaleString('en-IN')} sq ft carpet` : null,
    l.furnishing ? FURNISHING[l.furnishing] ?? l.furnishing : null,
    l.floorNumber != null ? formatFloor(l.floorNumber) : null,
  ].filter(Boolean);
  return (
    <main className="mx-auto flex w-full max-w-3xl flex-col gap-5 px-4 pt-6 pb-28" data-testid="shared-listing">
      <ShareBeacon code={code} />
      <header className="flex flex-col gap-1">
        <p className="text-ui-sm text-fg-muted">
          {v.recipientFirstName ? `For ${v.recipientFirstName}, ` : ''}shared by {v.agentName ?? v.orgName}
        </p>
        <h1 className="font-display text-h2 font-bold text-fg">{l.summary}</h1>
        <p className="text-ui text-fg-muted">
          {l.title}, {l.locality}
        </p>
        {gone ? <p className="mt-1 rounded-md bg-warning/10 px-3 py-2 text-ui-sm text-warning-text">This home is no longer available. Ask {v.agentName ?? 'us'} for similar options.</p> : null}
      </header>
      {l.price ? <p className="font-display text-h3 font-semibold text-fg">{l.price}</p> : null}
      {facts.length ? (
        <ul className="flex flex-wrap gap-2 text-ui-sm">
          {facts.map((f) => (
            <li key={f} className="rounded-full border border-border px-3 py-1">
              {f}
            </li>
          ))}
        </ul>
      ) : null}
      <section aria-label="Photos" className="flex flex-col gap-3">
        {v.photos.length === 0 ? <p className="text-ui-sm text-fg-muted">Photos coming soon.</p> : null}
        {v.photos.map((p, i) => (
          <div key={p.src + i} data-photo-index={i} className="overflow-hidden rounded-lg bg-neutral-100">
            <Image
              src={p.src}
              alt={p.alt}
              width={p.width}
              height={p.height}
              sizes="(max-width: 768px) 100vw, 768px"
              priority={i === 0}
              placeholder={p.blur ? 'blur' : 'empty'}
              blurDataURL={p.blur ?? undefined}
              className="h-auto w-full"
            />
          </div>
        ))}
      </section>
      {l.highlights.length ? (
        <ul className="list-disc pl-5 text-ui">
          {l.highlights.map((h) => (
            <li key={h}>{h}</li>
          ))}
        </ul>
      ) : null}
      {l.description ? <p className="whitespace-pre-line text-body text-fg">{l.description}</p> : null}
      <p className="text-caption text-fg-muted">
        Ref {l.code}. {v.orgName}, Andheri West, Mumbai.
      </p>
      <nav aria-label="Reply" className="fixed inset-x-0 bottom-0 flex gap-2 border-t border-border bg-surface/95 p-3 backdrop-blur">
        {wa ? (
          <TrackedCta code={code} event="cta_click" href={wa} className="flex flex-1 items-center justify-center gap-2 rounded-md bg-[#128C7E] px-4 py-3 font-semibold text-white">
            <MessageCircle className="size-5" aria-hidden /> WhatsApp {v.agentName?.split(' ')[0] ?? 'us'}
          </TrackedCta>
        ) : null}
        {v.agentPhone ? (
          <TrackedCta code={code} event="cta_click" href={`tel:${v.agentPhone}`} className="flex flex-1 items-center justify-center gap-2 rounded-md border border-border px-4 py-3 font-semibold">
            <Phone className="size-5" aria-hidden /> Call
          </TrackedCta>
        ) : null}
      </nav>
    </main>
  );
}

export default function Page({ params }: PageProps<'/s/[code]'>) {
  return (
    <Suspense fallback={<div className="mx-auto h-96 max-w-3xl animate-pulse rounded-lg bg-neutral-100" />}>
      <Shared params={params} />
    </Suspense>
  );
}
