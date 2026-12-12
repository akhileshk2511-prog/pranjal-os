/** FAQ accordion with native details/summary: no client JS. Pair with faqJsonLd on the page. */
export function FaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  if (!faqs.length) return null;
  return (
    <div className="flex flex-col gap-3">
      {faqs.map((f) => (
        <details key={f.q} className="group rounded-2xl bg-white px-5 py-2 ring-1 ring-sand-line transition-colors open:bg-ivory">
          <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between gap-4 font-display font-semibold text-ink [&::-webkit-details-marker]:hidden">
            {f.q}
            <span aria-hidden className="flex size-8 shrink-0 items-center justify-center rounded-full bg-sand text-ink transition-transform duration-300 group-open:rotate-45 group-open:bg-navy group-open:text-white">
              <svg viewBox="0 0 24 24" className="size-4" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round"><path d="M12 5v14M5 12h14" /></svg>
            </span>
          </summary>
          <p className="pb-4 pr-10 text-slate">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
