'use client';
// Public text for one building page: the description and search fields. Facts (floors, OC, amenities) are
// edited on the building record by the property team.
import { useRouter } from 'next/navigation';
import { useState, useTransition } from 'react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Counter, Field, inputCls, textareaCls } from '@/modules/cms/blog/components/field';
import { saveBuildingContent } from '../actions';
import type { BuildingEdit } from '../queries';

export function BuildingEditor({ building }: { building: BuildingEdit }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [description, setDescription] = useState(building.description);
  const [seoTitle, setSeoTitle] = useState(building.seo.title ?? '');
  const [seoDesc, setSeoDesc] = useState(building.seo.description ?? '');
  const save = () =>
    start(async () => {
      const r = await saveBuildingContent({ id: building.id, description, seo: { ...(seoTitle ? { title: seoTitle } : {}), ...(seoDesc ? { description: seoDesc } : {}) } });
      if (!r.ok) return void toast.error(r.error);
      toast.success(building.isPublished ? 'Saved. The building page shows it now.' : 'Saved');
      router.refresh();
    });
  return (
    <div className="flex max-w-3xl flex-col gap-4">
      {!building.isPublished ? (
        <p role="note" className="rounded-sm border border-warning/40 bg-warning/10 px-3 py-2 text-ui">This building is not on the website yet. The property team publishes it from the building record.</p>
      ) : null}
      <Field label="Description" hint={<span>Shown at the top of the building page. <Counter value={description} limit={1500} /></span>}>
        <textarea className={textareaCls} rows={8} value={description} onChange={(e) => setDescription(e.target.value)} data-testid="building-description" />
      </Field>
      <Field label="Search title" hint={<Counter value={seoTitle} limit={60} />}><input className={inputCls} value={seoTitle} onChange={(e) => setSeoTitle(e.target.value)} placeholder={`${building.name}, ${building.localityName}`} /></Field>
      <Field label="Meta description" hint={<Counter value={seoDesc} limit={155} />}><textarea className={textareaCls} rows={2} value={seoDesc} onChange={(e) => setSeoDesc(e.target.value)} /></Field>
      <div className="flex gap-3">
        <Button onClick={save} disabled={pending} data-testid="building-save">Save</Button>
        {building.isPublished ? <a href={`/buildings/${building.slug}`} target="_blank" rel="noreferrer" className="self-center text-ui text-primary underline">View building page</a> : null}
      </div>
    </div>
  );
}
