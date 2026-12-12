'use client';
// Area guide editor: intro, structured sections (paragraphs, bullets, "being verified" flag), FAQs, hero
// image and SEO. Live data on the public page (rents, prices, listings, buildings) is computed, not typed here.
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { formatDate } from '@/lib/format';
import { Counter, Field, inputCls, textareaCls } from '@/modules/cms/blog/components/field';
import { StatusBadge } from '@/modules/cms/blog/components/status-badge';
import { ImagePicker } from '@/modules/cms/media/components/image-picker';
import { saveAreaGuide } from '../actions';
import type { AreaEdit } from '../queries';
import { SECTION_PRESETS, splitBullets, splitParagraphs } from '../schema';

interface DraftSection {
  key: string;
  heading: string;
  paragraphs: string;
  bullets: string;
  toVerify: boolean;
}

const toDraft = (s: AreaEdit['sections'][number]): DraftSection => ({
  key: s.key, heading: s.heading, paragraphs: s.paragraphs.join('\n\n'), bullets: s.bullets.join('\n'), toVerify: s.toVerify,
});

export function AreaEditor({ area, canPublish }: { area: AreaEdit; canPublish: boolean }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [title, setTitle] = useState(area.title);
  const [intro, setIntro] = useState(area.intro);
  const [sections, setSections] = useState<DraftSection[]>(area.sections.map(toDraft));
  const [faqs, setFaqs] = useState(area.faqs);
  const [hero, setHero] = useState<{ id: string; url: string } | null>(area.heroMediaId && area.heroUrl ? { id: area.heroMediaId, url: area.heroUrl } : null);
  const [picker, setPicker] = useState(false);
  const [seoTitle, setSeoTitle] = useState(area.seo.title ?? '');
  const [seoDesc, setSeoDesc] = useState(area.seo.description ?? '');
  const [reviewed, setReviewed] = useState(false);

  const patch = (i: number, p: Partial<DraftSection>) => setSections((s) => s.map((x, j) => (j === i ? { ...x, ...p } : x)));
  const move = (i: number, d: -1 | 1) =>
    setSections((s) => {
      const j = i + d;
      if (j < 0 || j >= s.length) return s;
      const next = [...s];
      [next[i], next[j]] = [next[j]!, next[i]!];
      return next;
    });
  const unusedPresets = SECTION_PRESETS.filter((p) => !sections.some((s) => s.key === p.key));

  const submit = (publish: 'keep' | 'publish' | 'unpublish') =>
    start(async () => {
      const r = await saveAreaGuide({
        microMarketId: area.microMarketId,
        title,
        intro,
        sections: sections.map((s) => ({ key: s.key, heading: s.heading, paragraphs: splitParagraphs(s.paragraphs), bullets: splitBullets(s.bullets), toVerify: s.toVerify })),
        faqs: faqs.filter((f) => f.q.trim() && f.a.trim()),
        heroMediaId: hero?.id ?? null,
        seo: { ...(seoTitle ? { title: seoTitle } : {}), ...(seoDesc ? { description: seoDesc } : {}) },
        reviewed,
        publish,
      });
      if (!r.ok) {
        const first = Object.values(r.fieldErrors ?? {})[0]?.[0];
        return void toast.error(first ? `${r.error}: ${first}` : r.error);
      }
      setReviewed(false);
      toast.success(publish === 'publish' ? 'Published. The area page shows it now.' : publish === 'unpublish' ? 'Unpublished' : 'Saved');
      router.refresh();
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_320px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Field label="Title"><input className={inputCls} value={title} onChange={(e) => setTitle(e.target.value)} data-testid="area-title" /></Field>
        <Field label="Introduction" hint={<Counter value={intro} limit={600} />}>
          <textarea className={textareaCls} rows={3} value={intro} onChange={(e) => setIntro(e.target.value)} data-testid="area-intro" />
        </Field>

        <ol className="flex flex-col gap-3" data-testid="area-sections">
          {sections.map((s, i) => (
            <li key={s.key} className="rounded-md border border-border p-3">
              <div className="flex flex-wrap items-center gap-2">
                <input className={`${inputCls} flex-1 font-semibold`} value={s.heading} onChange={(e) => patch(i, { heading: e.target.value })} aria-label={`Section ${i + 1} heading`} />
                <Button variant="ghost" size="sm" onClick={() => move(i, -1)} disabled={i === 0} aria-label="Move up">Up</Button>
                <Button variant="ghost" size="sm" onClick={() => move(i, 1)} disabled={i === sections.length - 1} aria-label="Move down">Down</Button>
                <Button variant="ghost" size="sm" onClick={() => setSections(sections.filter((_, j) => j !== i))}>Remove</Button>
              </div>
              <Field label="Paragraphs" hint="Leave a blank line between paragraphs." className="mt-2">
                <textarea className={textareaCls} rows={4} value={s.paragraphs} onChange={(e) => patch(i, { paragraphs: e.target.value })} aria-label={`${s.heading} paragraphs`} />
              </Field>
              <Field label="Bullet points" hint="One per line. Optional." className="mt-2">
                <textarea className={textareaCls} rows={3} value={s.bullets} onChange={(e) => patch(i, { bullets: e.target.value })} aria-label={`${s.heading} bullets`} />
              </Field>
              <label className="mt-2 flex items-center gap-2 text-ui">
                <input type="checkbox" checked={s.toVerify} onChange={(e) => patch(i, { toVerify: e.target.checked })} /> Facts still being verified (the site says so)
              </label>
            </li>
          ))}
        </ol>
        <div className="flex flex-wrap gap-2">
          {unusedPresets.map((p) => (
            <Button key={p.key} variant="secondary" size="sm" onClick={() => setSections([...sections, { key: p.key, heading: p.heading, paragraphs: '', bullets: '', toVerify: true }])}>
              Add {p.heading.toLowerCase()}
            </Button>
          ))}
          <Button
            variant="secondary"
            size="sm"
            onClick={() => {
              let n = sections.length + 1;
              while (sections.some((s) => s.key === `section-${n}`)) n++;
              setSections([...sections, { key: `section-${n}`, heading: 'New section', paragraphs: '', bullets: '', toVerify: true }]);
            }}
          >
            Add a custom section
          </Button>
        </div>

        <section className="rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Questions and answers</h2>
          <ul className="mt-3 flex flex-col gap-3">
            {faqs.map((f, i) => (
              <li key={i} className="flex flex-col gap-1 rounded-sm bg-neutral-50 p-2">
                <input className={inputCls} value={f.q} placeholder="Question" aria-label={`Question ${i + 1}`} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x)))} />
                <textarea className={textareaCls} rows={2} value={f.a} placeholder="Answer" aria-label={`Answer ${i + 1}`} onChange={(e) => setFaqs(faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x)))} />
                <Button variant="ghost" size="sm" className="self-start" onClick={() => setFaqs(faqs.filter((_, j) => j !== i))}>Remove</Button>
              </li>
            ))}
          </ul>
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => setFaqs([...faqs, { q: '', a: '' }])}>Add a question</Button>
        </section>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
        <section className="rounded-md border border-border p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-ui font-semibold text-fg">Publishing</h2>
            <StatusBadge status={area.status} />
          </div>
          <p className="mt-1 text-caption text-fg-muted">
            {area.lastReviewedAt ? `Facts last checked ${formatDate(area.lastReviewedAt)}.` : 'Facts not checked yet.'}
          </p>
          <label className="mt-2 flex items-center gap-2 text-ui"><input type="checkbox" checked={reviewed} onChange={(e) => setReviewed(e.target.checked)} data-testid="area-reviewed" /> I checked the facts today</label>
          <div className="mt-3 flex flex-col gap-2">
            <Button variant="secondary" onClick={() => submit('keep')} disabled={pending} data-testid="area-save">Save</Button>
            {canPublish ? (
              area.status === 'published' ? (
                <>
                  <Button onClick={() => submit('publish')} disabled={pending} data-testid="area-publish">Save and update the site</Button>
                  <Button variant="ghost" onClick={() => submit('unpublish')} disabled={pending}>Unpublish</Button>
                </>
              ) : (
                <Button onClick={() => submit('publish')} disabled={pending} data-testid="area-publish">Publish</Button>
              )
            ) : null}
            <a href={`/areas/${area.slug}`} target="_blank" rel="noreferrer" className="text-center text-ui text-primary underline">View area page</a>
          </div>
        </section>
        <section className="rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Hero image</h2>
          {hero ? (
            // eslint-disable-next-line @next/next/no-img-element -- admin preview from our media bucket
            <img src={hero.url} alt="" className="mt-2 aspect-[16/9] w-full rounded-sm object-cover" />
          ) : <p className="mt-1 text-caption text-fg-muted">Optional.</p>}
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setPicker(true)}>{hero ? 'Change' : 'Choose image'}</Button>
            {hero ? <Button variant="ghost" size="sm" onClick={() => setHero(null)}>Remove</Button> : null}
          </div>
          <ImagePicker open={picker} onOpenChange={setPicker} onPick={(m) => setHero({ id: m.id, url: m.thumbUrl })} />
        </section>
        <section className="flex flex-col gap-3 rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Search engines</h2>
          <Field label="Search title" hint={<Counter value={seoTitle} limit={60} />}><input className={inputCls} value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder={`${area.name} area guide: rents, prices and metro`} /></Field>
          <Field label="Meta description" hint={<Counter value={seoDesc} limit={155} />}><textarea className={textareaCls} rows={3} value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} placeholder="Defaults to the introduction" /></Field>
        </section>
      </aside>
    </div>
  );
}
