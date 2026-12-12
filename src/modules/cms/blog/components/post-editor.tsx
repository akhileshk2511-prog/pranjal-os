'use client';
// Blog and guide editor: TipTap body, details, cover, related listings and areas, FAQs, SEO with a search
// preview, and publish controls (publish now, schedule, unpublish, archive).
import dynamic from 'next/dynamic';
import { useRouter } from 'next/navigation';
import { useEffect, useMemo, useRef, useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { slugify } from '@/lib/slug';
import { ImagePicker } from '@/modules/cms/media/components/image-picker';
import { docToText, EMPTY_DOC, wordCount, type DocNode } from '../doc';
import { seoHints, SEO_LIMITS } from '../schema';
import { createCategory, findListingsForPost, publishPost, savePost } from '../actions';
import type { Option, PostEdit, PostKind } from '../queries';
import { Counter, Field, inputCls, textareaCls } from './field';
import { StatusBadge } from './status-badge';

const RichEditor = dynamic(() => import('./rich-editor'), {
  ssr: false,
  loading: () => <div className="min-h-[460px] animate-pulse rounded-sm border border-border bg-neutral-50" aria-label="Loading editor" />,
});

type Cat = Option & { kind: PostKind };

function toLocalInput(iso: string | null): string {
  const d = iso ? new Date(iso) : new Date(Date.now() + 24 * 3600_000);
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

export function PostEditor({
  post, kind: initialKind, options, canPublish, siteUrl,
}: {
  post: PostEdit | null;
  kind: PostKind;
  options: { categories: Cat[]; authors: Option[]; areas: Option[] };
  canPublish: boolean;
  siteUrl: string;
}) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [kind, setKind] = useState<PostKind>(post?.kind ?? initialKind);
  const [title, setTitle] = useState(post?.title ?? '');
  const [slug, setSlug] = useState(post?.slug ?? '');
  const slugTouched = useRef(Boolean(post));
  const [excerpt, setExcerpt] = useState(post?.excerpt ?? '');
  const body = useRef<DocNode>(post?.body ?? EMPTY_DOC);
  const [words, setWords] = useState(() => (post ? wordCount(docToText(post.body)) : 0));
  const [dirty, setDirty] = useState(false);
  const [cats, setCats] = useState<Cat[]>(options.categories);
  const [categoryId, setCategoryId] = useState(post?.categoryId ?? '');
  const [newCat, setNewCat] = useState('');
  const [authorUserId, setAuthor] = useState(post?.authorUserId ?? '');
  const [cover, setCover] = useState<{ id: string; url: string } | null>(post?.coverMediaId && post.coverUrl ? { id: post.coverMediaId, url: post.coverUrl } : null);
  const [coverPicker, setCoverPicker] = useState(false);
  const [related, setRelated] = useState(post?.relatedListings ?? []);
  const [lq, setLq] = useState('');
  const [lres, setLres] = useState<{ id: string; code: string; title: string }[]>([]);
  const [areaIds, setAreaIds] = useState<string[]>(post?.relatedMicroMarketIds ?? []);
  const [faqs, setFaqs] = useState(post?.faqs ?? []);
  const [seoTitle, setSeoTitle] = useState(post?.seo.title ?? '');
  const [seoDesc, setSeoDesc] = useState(post?.seo.description ?? '');
  const [noindex, setNoindex] = useState(Boolean(post?.seo.noindex));
  const [when, setWhen] = useState(toLocalInput(post?.scheduledAt ?? null));

  const touch = () => setDirty(true);
  useEffect(() => {
    if (!slugTouched.current) setSlug(slugify(title).slice(0, 80));
  }, [title]);
  useEffect(() => {
    const t = setTimeout(async () => setLres(lq.trim().length >= 2 ? await findListingsForPost(lq) : []), 200);
    return () => clearTimeout(t);
  }, [lq]);
  useEffect(() => {
    const warn = (e: BeforeUnloadEvent) => {
      if (dirty) e.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [dirty]);

  const hints = useMemo(() => seoHints({ title, excerpt, seo: { title: seoTitle, description: seoDesc }, bodyWords: words }), [title, excerpt, seoTitle, seoDesc, words]);
  const path = kind === 'guide' ? `/guides/${slug || 'your-slug'}` : `/blog/${slug || 'your-slug'}`;

  function payload() {
    return {
      ...(post ? { id: post.id } : {}),
      kind, title, slug, excerpt, body: body.current,
      categoryId: categoryId || null, authorUserId: authorUserId || null, coverMediaId: cover?.id ?? null,
      relatedListingIds: related.map((r) => r.id), relatedMicroMarketIds: areaIds,
      faqs: faqs.filter((f) => f.q.trim() && f.a.trim()),
      seo: { ...(seoTitle ? { title: seoTitle } : {}), ...(seoDesc ? { description: seoDesc } : {}), ...(noindex ? { noindex: true } : {}) },
    };
  }

  async function save(): Promise<string | null> {
    const r = await savePost(payload());
    if (!r.ok) {
      setErrors(Object.fromEntries(Object.entries(r.fieldErrors ?? {}).map(([k, v]) => [k, v[0] ?? 'Check this field'])));
      toast.error(r.error);
      return null;
    }
    setErrors({});
    setDirty(false);
    return r.data.id;
  }

  const onSave = () =>
    start(async () => {
      const id = await save();
      if (!id) return;
      toast.success('Saved');
      if (!post) router.replace(`/app/cms/posts/${id}`);
      else router.refresh();
    });

  const onPublish = (mode: 'now' | 'schedule' | 'unpublish' | 'archive') =>
    start(async () => {
      const id = dirty || !post ? await save() : post.id;
      if (!id) return;
      const at = mode === 'schedule' ? new Date(when).toISOString() : undefined;
      const r = await publishPost({ id, mode, ...(at ? { at } : {}) });
      if (!r.ok) {
        toast.error(r.error);
        if (!post) router.replace(`/app/cms/posts/${id}`);
        return;
      }
      toast.success(mode === 'now' ? 'Published. The site shows it now.' : mode === 'schedule' ? 'Scheduled' : mode === 'unpublish' ? 'Moved back to draft' : 'Archived');
      if (!post) router.replace(`/app/cms/posts/${id}`);
      else router.refresh();
    });

  const addCategory = () =>
    start(async () => {
      if (!newCat.trim()) return;
      const r = await createCategory({ kind, name: newCat });
      if (!r.ok) return void toast.error(r.error);
      setCats((c) => (c.some((x) => x.id === r.data.id) ? c : [...c, r.data]));
      setCategoryId(r.data.id);
      setNewCat('');
      touch();
    });

  return (
    <div className="grid gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
      <div className="flex min-w-0 flex-col gap-4">
        <Field label="Title" error={errors.title}>
          <input className={`${inputCls} h-11 text-h4 font-semibold`} value={title} onChange={(e) => { setTitle(e.target.value); touch(); }} placeholder="What is this post about?" data-testid="post-title" />
        </Field>
        <Field label="Address" hint={<span>{siteUrl}{path}</span>} error={errors.slug}>
          <input className={inputCls} value={slug} onChange={(e) => { slugTouched.current = true; setSlug(e.target.value.toLowerCase()); touch(); }} data-testid="post-slug" />
        </Field>
        <Field label="Excerpt" hint={<Counter value={excerpt} limit={SEO_LIMITS.description} />} error={errors.excerpt}>
          <textarea className={textareaCls} rows={2} value={excerpt} onChange={(e) => { setExcerpt(e.target.value); touch(); }} placeholder="One or two sentences shown on the blog list and in search results" data-testid="post-excerpt" />
        </Field>
        <div>
          <span className="mb-1 block text-ui font-medium text-fg">Body</span>
          <RichEditor
            initial={post?.body ?? EMPTY_DOC}
            onChange={(doc, w) => {
              body.current = doc;
              setWords(w);
              touch();
            }}
          />
          <p className="mt-1 text-caption text-fg-muted">{words} words, about {Math.max(1, Math.round(words / 200))} min read</p>
        </div>

        <section className="rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Questions and answers</h2>
          <p className="text-caption text-fg-muted">Shown at the end of the post and marked up for search engines.</p>
          <ul className="mt-3 flex flex-col gap-3">
            {faqs.map((f, i) => (
              <li key={i} className="flex flex-col gap-1 rounded-sm bg-neutral-50 p-2">
                <input className={inputCls} value={f.q} placeholder="Question" aria-label={`Question ${i + 1}`} onChange={(e) => { setFaqs(faqs.map((x, j) => (j === i ? { ...x, q: e.target.value } : x))); touch(); }} />
                <textarea className={textareaCls} rows={2} value={f.a} placeholder="Answer" aria-label={`Answer ${i + 1}`} onChange={(e) => { setFaqs(faqs.map((x, j) => (j === i ? { ...x, a: e.target.value } : x))); touch(); }} />
                <Button variant="ghost" size="sm" className="self-start" onClick={() => { setFaqs(faqs.filter((_, j) => j !== i)); touch(); }}>Remove</Button>
              </li>
            ))}
          </ul>
          <Button variant="secondary" size="sm" className="mt-2" onClick={() => setFaqs([...faqs, { q: '', a: '' }])}>Add a question</Button>
        </section>

        <section className="rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Search engines</h2>
          <div className="mt-3 grid gap-3">
            <Field label="Search title" hint={<Counter value={seoTitle || title} limit={SEO_LIMITS.title} />}>
              <input className={inputCls} value={seoTitle} onChange={(e) => { setSeoTitle(e.target.value); touch(); }} placeholder={title || 'Defaults to the post title'} data-testid="seo-title" />
            </Field>
            <Field label="Meta description" hint={<Counter value={seoDesc || excerpt} limit={SEO_LIMITS.description} />}>
              <textarea className={textareaCls} rows={2} value={seoDesc} onChange={(e) => { setSeoDesc(e.target.value); touch(); }} placeholder={excerpt || 'Defaults to the excerpt'} />
            </Field>
            <label className="flex items-center gap-2 text-ui"><input type="checkbox" checked={noindex} onChange={(e) => { setNoindex(e.target.checked); touch(); }} /> Hide from search engines</label>
            <div className="rounded-sm border border-border bg-surface p-3" aria-label="Search result preview">
              <p className="truncate text-caption text-fg-muted">{siteUrl}{path}</p>
              <p className="truncate text-body font-medium text-[#1a0dab]">{seoTitle || title || 'Post title'}</p>
              <p className="line-clamp-2 text-ui text-fg-muted">{seoDesc || excerpt || 'Add an excerpt or meta description.'}</p>
            </div>
            {hints.length ? <ul className="list-disc pl-5 text-caption text-warning-text" data-testid="seo-hints">{hints.map((h) => <li key={h}>{h}</li>)}</ul> : null}
          </div>
        </section>
      </div>

      <aside className="flex flex-col gap-4 lg:sticky lg:top-4 lg:self-start">
        <section className="rounded-md border border-border p-4">
          <div className="flex items-center justify-between">
            <h2 className="text-ui font-semibold text-fg">Publishing</h2>
            {post ? <StatusBadge status={post.status} scheduledAt={post.scheduledAt} /> : <StatusBadge status="draft" />}
          </div>
          <div className="mt-3 flex flex-col gap-2">
            <Button onClick={onSave} disabled={pending} variant="secondary" data-testid="post-save">{dirty || !post ? 'Save draft' : 'Saved'}</Button>
            {canPublish ? (
              <>
                {post?.status !== 'published' ? (
                  <Button onClick={() => onPublish('now')} disabled={pending} data-testid="post-publish">Publish now</Button>
                ) : (
                  <Button onClick={() => onPublish('now')} disabled={pending || !dirty} data-testid="post-update">Update live post</Button>
                )}
                <div className="flex gap-2">
                  <input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} className={`${inputCls} flex-1`} aria-label="Publish at" data-testid="post-when" />
                  <Button variant="secondary" onClick={() => onPublish('schedule')} disabled={pending} data-testid="post-schedule">Schedule</Button>
                </div>
                {post && (post.status === 'published' || post.status === 'scheduled') ? (
                  <Button variant="ghost" onClick={() => onPublish('unpublish')} disabled={pending} data-testid="post-unpublish">Unpublish</Button>
                ) : null}
                {post && post.status !== 'archived' ? <Button variant="ghost" onClick={() => onPublish('archive')} disabled={pending}>Archive</Button> : null}
                {post?.status === 'published' ? (
                  <a href={path} target="_blank" rel="noreferrer" className="text-center text-ui text-primary underline" data-testid="post-view">View on the site</a>
                ) : null}
              </>
            ) : (
              <p className="text-caption text-fg-muted">A director or content editor publishes posts.</p>
            )}
          </div>
        </section>

        <section className="flex flex-col gap-3 rounded-md border border-border p-4">
          <Field label="Type">
            <select className={inputCls} value={kind} onChange={(e) => { setKind(e.target.value as PostKind); setCategoryId(''); touch(); }} data-testid="post-kind">
              <option value="blog">Blog post</option>
              <option value="guide">Guide</option>
            </select>
          </Field>
          <Field label="Category">
            <select className={inputCls} value={categoryId} onChange={(e) => { setCategoryId(e.target.value); touch(); }} data-testid="post-category">
              <option value="">None</option>
              {cats.filter((c) => c.kind === kind).map((c) => <option key={c.id} value={c.id}>{c.label}</option>)}
            </select>
          </Field>
          <div className="flex gap-2">
            <input className={`${inputCls} flex-1`} value={newCat} onChange={(e) => setNewCat(e.target.value)} placeholder="New category" aria-label="New category name" />
            <Button variant="secondary" size="sm" onClick={addCategory} disabled={pending || !newCat.trim()}>Add</Button>
          </div>
          <Field label="Author">
            <select className={inputCls} value={authorUserId} onChange={(e) => { setAuthor(e.target.value); touch(); }}>
              <option value="">Pranjal Properties team</option>
              {options.authors.map((a) => <option key={a.id} value={a.id}>{a.label}</option>)}
            </select>
          </Field>
        </section>

        <section className="rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Cover image</h2>
          {cover ? (
            // eslint-disable-next-line @next/next/no-img-element -- admin preview from our media bucket
            <img src={cover.url} alt="" className="mt-2 aspect-[16/9] w-full rounded-sm object-cover" />
          ) : (
            <p className="mt-1 text-caption text-fg-muted">Optional. Used on the blog list and when the post is shared.</p>
          )}
          <div className="mt-2 flex gap-2">
            <Button variant="secondary" size="sm" onClick={() => setCoverPicker(true)}>{cover ? 'Change' : 'Choose image'}</Button>
            {cover ? <Button variant="ghost" size="sm" onClick={() => { setCover(null); touch(); }}>Remove</Button> : null}
          </div>
          <ImagePicker open={coverPicker} onOpenChange={setCoverPicker} title="Choose a cover image" onPick={(m) => { setCover({ id: m.id, url: m.thumbUrl }); touch(); }} />
        </section>

        <section className="rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Related listings</h2>
          <p className="text-caption text-fg-muted">Up to 6 live listings shown under the post.</p>
          <ul className="mt-2 flex flex-col gap-1" data-testid="related-listings">
            {related.map((r) => (
              <li key={r.id} className="flex items-center justify-between gap-2 rounded-xs bg-neutral-50 px-2 py-1 text-ui">
                <span className="truncate"><b>{r.code}</b> {r.title}</span>
                <button type="button" className="text-caption text-fg-muted hover:text-danger-text" aria-label={`Remove ${r.code}`} onClick={() => { setRelated(related.filter((x) => x.id !== r.id)); touch(); }}>Remove</button>
              </li>
            ))}
          </ul>
          {related.length < 6 ? (
            <div className="relative mt-2">
              <input className={inputCls} value={lq} onChange={(e) => setLq(e.target.value)} placeholder="Search code or title" aria-label="Find a listing" data-testid="related-search" />
              {lres.length ? (
                <ul className="absolute z-20 mt-1 w-full rounded-sm border border-border bg-surface shadow-md">
                  {lres.filter((x) => !related.some((r) => r.id === x.id)).map((x) => (
                    <li key={x.id}>
                      <button type="button" className="block w-full truncate px-2 py-1.5 text-left text-ui hover:bg-neutral-50" onClick={() => { setRelated([...related, x]); setLq(''); setLres([]); touch(); }}>
                        <b>{x.code}</b> {x.title}
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}
        </section>

        <section className="rounded-md border border-border p-4">
          <h2 className="text-ui font-semibold text-fg">Related areas</h2>
          <div className="mt-2 flex max-h-40 flex-wrap gap-1 overflow-y-auto">
            {options.areas.map((a) => {
              const on = areaIds.includes(a.id);
              return (
                <button
                  key={a.id}
                  type="button"
                  aria-pressed={on}
                  disabled={!on && areaIds.length >= 6}
                  onClick={() => { setAreaIds(on ? areaIds.filter((x) => x !== a.id) : [...areaIds, a.id]); touch(); }}
                  className={`rounded-full border px-2 py-0.5 text-caption disabled:opacity-40 ${on ? 'border-primary bg-primary text-primary-fg' : 'border-border text-fg'}`}
                >
                  {a.label}
                </button>
              );
            })}
          </div>
        </section>
      </aside>
    </div>
  );
}
