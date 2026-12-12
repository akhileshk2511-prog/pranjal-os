'use client';
// Header and footer menu editor. Reorder with the arrows; changes go live when saved.
import * as React from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { saveMenu } from '../actions';
import type { FooterColumn, MenuLink } from '../schema';

function move<T>(arr: T[], i: number, d: -1 | 1): T[] {
  const j = i + d;
  if (j < 0 || j >= arr.length) return arr;
  const next = [...arr];
  [next[i], next[j]] = [next[j]!, next[i]!];
  return next;
}

function LinkRows({ links, onChange, prefix, pages }: { links: MenuLink[]; onChange: (l: MenuLink[]) => void; prefix: string; pages: { title: string; path: string }[] }) {
  return (
    <ol className="flex flex-col gap-2">
      {links.map((l, i) => (
        <li key={i} className="grid grid-cols-[1fr_1fr_auto] items-center gap-2" data-testid={`${prefix}-row`}>
          <Input aria-label={`Label ${i + 1}`} value={l.label} onChange={(e) => onChange(links.map((x, k) => (k === i ? { ...x, label: e.target.value } : x)))} />
          <Input aria-label={`Link ${i + 1}`} value={l.href} list={`${prefix}-pages`} onChange={(e) => onChange(links.map((x, k) => (k === i ? { ...x, href: e.target.value } : x)))} />
          <div className="flex">
            <Button variant="ghost" size="icon-sm" aria-label="Move up" disabled={i === 0} onClick={() => onChange(move(links, i, -1))}><ArrowUp aria-hidden /></Button>
            <Button variant="ghost" size="icon-sm" aria-label="Move down" disabled={i === links.length - 1} onClick={() => onChange(move(links, i, 1))}><ArrowDown aria-hidden /></Button>
            <Button variant="ghost" size="icon-sm" aria-label={`Remove ${l.label || 'link'}`} onClick={() => onChange(links.filter((_, k) => k !== i))}><Trash2 aria-hidden /></Button>
          </div>
        </li>
      ))}
      <datalist id={`${prefix}-pages`}>
        {pages.map((p) => <option key={p.path} value={p.path}>{p.title}</option>)}
      </datalist>
      <li>
        <Button variant="secondary" size="sm" onClick={() => onChange([...links, { label: '', href: '/' }])}><Plus aria-hidden /> Add link</Button>
      </li>
    </ol>
  );
}

export function MenuEditor({ header: h0, footer: f0, edited, pages, canEdit }: { header: MenuLink[]; footer: FooterColumn[]; edited: { header: boolean; footer: boolean }; pages: { title: string; path: string }[]; canEdit: boolean }) {
  const [header, setHeader] = React.useState(h0);
  const [footer, setFooter] = React.useState(f0);
  const [pending, start] = React.useTransition();

  const saveHeader = () =>
    start(async () => {
      const r = await saveMenu({ key: 'header', items: header });
      if (r.ok) toast.success('Header menu saved. It is live now');
      else toast.error(r.error);
    });
  const saveFooter = () =>
    start(async () => {
      const r = await saveMenu({ key: 'footer', items: footer.map((c) => ({ label: c.title, href: '', children: c.links })) });
      if (r.ok) toast.success('Footer saved. It is live now');
      else toast.error(r.error);
    });

  return (
    <Tabs defaultValue="header">
      <TabsList>
        <TabsTrigger value="header">Header</TabsTrigger>
        <TabsTrigger value="footer">Footer</TabsTrigger>
      </TabsList>
      <TabsContent value="header" className="mt-4 flex flex-col gap-4">
        <p className="text-ui-sm text-fg-muted">{edited.header ? 'Edited menu.' : 'These are the built-in links. Save to take control of them.'} Up to 9 links. The WhatsApp button is always shown.</p>
        <LinkRows prefix="header" links={header} onChange={setHeader} pages={pages} />
        {canEdit ? <div><Button onClick={saveHeader} disabled={pending} data-testid="save-header">Save header</Button></div> : null}
      </TabsContent>
      <TabsContent value="footer" className="mt-4 flex flex-col gap-6">
        <p className="text-ui-sm text-fg-muted">Up to 5 columns. The MahaRERA line and legal note always show.</p>
        {footer.map((c, i) => (
          <fieldset key={i} className="rounded-lg border border-border p-4">
            <div className="mb-3 flex items-center gap-2">
              <Input aria-label={`Column ${i + 1} title`} value={c.title} onChange={(e) => setFooter(footer.map((x, k) => (k === i ? { ...x, title: e.target.value } : x)))} className="max-w-xs font-medium" />
              <Button variant="ghost" size="icon-sm" aria-label="Move column left" disabled={i === 0} onClick={() => setFooter(move(footer, i, -1))}><ArrowUp aria-hidden /></Button>
              <Button variant="ghost" size="icon-sm" aria-label="Move column right" disabled={i === footer.length - 1} onClick={() => setFooter(move(footer, i, 1))}><ArrowDown aria-hidden /></Button>
              <Button variant="ghost" size="icon-sm" aria-label={`Remove column ${c.title}`} onClick={() => setFooter(footer.filter((_, k) => k !== i))}><Trash2 aria-hidden /></Button>
            </div>
            <LinkRows prefix={`footer-${i}`} links={c.links} onChange={(links) => setFooter(footer.map((x, k) => (k === i ? { ...x, links } : x)))} pages={pages} />
          </fieldset>
        ))}
        {footer.length < 5 ? <div><Button variant="secondary" size="sm" onClick={() => setFooter([...footer, { title: 'New column', links: [] }])}><Plus aria-hidden /> Add column</Button></div> : null}
        {canEdit ? <div><Button onClick={saveFooter} disabled={pending}>Save footer</Button></div> : null}
      </TabsContent>
    </Tabs>
  );
}
