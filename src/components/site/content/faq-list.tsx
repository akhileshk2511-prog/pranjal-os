/** FAQ accordion with native details/summary: no client JS. Pair with faqJsonLd on the page. */
export function FaqList({ faqs }: { faqs: { q: string; a: string }[] }) {
  if (!faqs.length) return null;
  return (
    <div className="divide-y divide-line rounded-2xl border border-line">
      {faqs.map((f) => (
        <details key={f.q} className="group px-5 py-4">
          <summary className="flex min-h-11 cursor-pointer list-none items-center justify-between gap-4 font-medium text-ink">
            {f.q}
            <span aria-hidden className="text-slate transition-transform group-open:rotate-45">+</span>
          </summary>
          <p className="mt-2 text-slate">{f.a}</p>
        </details>
      ))}
    </div>
  );
}
