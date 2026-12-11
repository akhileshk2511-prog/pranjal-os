import type { Metadata } from 'next';
import { PageHeader } from '@/components/app/page-header';
import { StatTile } from '@/components/app/stat-tile';
import { EmptyState } from '@/components/brand/empty-state';
import { Logo } from '@/components/brand/logo';
import { PSpiralLoader } from '@/components/brand/p-spiral-loader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Kbd } from '@/components/ui/kbd';
import { Label } from '@/components/ui/label';
import { Skeleton } from '@/components/ui/skeleton';
import { Switch } from '@/components/ui/switch';
import { formatArea, formatINR, formatINRCompact, formatPerSqft, formatPhone, formatRent } from '@/lib/format';

export const metadata: Metadata = { title: 'Design tokens' };

const SCALES: { name: string; steps: string[] }[] = [
  { name: 'brand', steps: ['50', '100', '200', '300', '400', '500', '600', '700', '800', '900', '950'] },
  { name: 'crimson', steps: ['50', '100', '500', '600', '700'] },
  { name: 'neutral', steps: ['0', '25', '50', '100', '200', '300', '400', '500', '600', '700', '800', '900'] },
];
const STATUS = ['success', 'warning', 'danger', 'info'];
const CHART = ['1', '2', '3', '4', '5', '6', '7', '8'];
const TYPE = [
  ['display-xl', 'Display XL'],
  ['display', 'Display'],
  ['h1', 'Heading 1'],
  ['h2', 'Heading 2'],
  ['h3', 'Heading 3'],
  ['h4', 'Heading 4'],
  ['body-lg', 'Body large'],
  ['body', 'Body'],
  ['ui', 'UI text'],
  ['ui-sm', 'UI small'],
  ['caption', 'Caption'],
] as const;
const DURATIONS = ['micro', 'fast', 'panel', 'base', 'moderate', 'slow'];

function Swatch({ v, label }: { v: string; label: string }) {
  return (
    <div className="flex flex-col gap-1">
      <div className="h-12 rounded-sm border border-border" style={{ background: `var(${v})` }} />
      <span className="text-caption text-fg-muted">{label}</span>
    </div>
  );
}

export default function TokensPage() {
  return (
    <div className="mx-auto max-w-6xl pb-16">
      <PageHeader title="Design tokens" description="Every token from the design system, rendered live. Toggle dark mode in the top bar." />
      <div className="flex flex-col gap-6 px-4 md:px-6">
        <Card>
          <CardHeader><CardTitle>Brand</CardTitle></CardHeader>
          <CardContent className="flex flex-wrap items-center gap-6">
            <span className="rounded-sm bg-white p-3"><Logo height={40} /></span>
            <Logo variant="icon" height={40} />
            <PSpiralLoader />
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Colour</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-5">
            {SCALES.map((s) => (
              <div key={s.name}>
                <h3 className="mb-2 text-ui-sm font-semibold capitalize">{s.name}</h3>
                <div className="grid grid-cols-6 gap-2 md:grid-cols-12">
                  {s.steps.map((st) => (
                    <Swatch key={st} v={`--color-${s.name}-${st}`} label={st} />
                  ))}
                </div>
              </div>
            ))}
            <div>
              <h3 className="mb-2 text-ui-sm font-semibold">Status and chart</h3>
              <div className="grid grid-cols-6 gap-2 md:grid-cols-12">
                {STATUS.map((s) => <Swatch key={s} v={`--color-${s}`} label={s} />)}
                {CHART.map((c) => <Swatch key={c} v={`--color-chart-${c}`} label={`chart ${c}`} />)}
              </div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Typography</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-2">
            {TYPE.map(([k, label]) => (
              <div key={k} className="flex items-baseline gap-4">
                <span className="w-24 shrink-0 text-caption text-fg-muted">{k}</span>
                <span className={k.startsWith('display') || k.startsWith('h') ? 'font-display font-bold' : ''} style={{ fontSize: `var(--text-${k})`, lineHeight: `var(--text-${k}--line-height)` }}>
                  {label}: 2 BHK in Lokhandwala
                </span>
              </div>
            ))}
            <p className="tnum mt-2 text-ui">
              Tabular numbers: {formatINR(1250000000)} · {formatINRCompact(1250000000)} · {formatRent(8500000)} ·{' '}
              {formatPerSqft(4140000)} · {formatArea(1050, 'carpet')} · {formatPhone('+919000001234')}
            </p>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Components</CardTitle></CardHeader>
          <CardContent className="flex flex-col gap-5">
            <div className="flex flex-wrap gap-2">
              <Button>Primary</Button>
              <Button variant="secondary">Secondary</Button>
              <Button variant="subtle">Subtle</Button>
              <Button variant="ghost">Ghost</Button>
              <Button variant="danger">Delete</Button>
              <Button variant="link">Link</Button>
            </div>
            <div className="flex flex-wrap gap-2">
              <Badge>Neutral</Badge>
              <Badge variant="brand">Available</Badge>
              <Badge variant="accent">Exclusive</Badge>
              <Badge variant="success">Rented</Badge>
              <Badge variant="warning">On hold</Badge>
              <Badge variant="danger">Overdue</Badge>
              <Badge variant="info">New</Badge>
            </div>
            <div className="grid gap-4 md:grid-cols-3">
              <div className="flex flex-col gap-1.5">
                <Label htmlFor="demo-input">Phone</Label>
                <Input id="demo-input" placeholder="+91 90000 01234" />
              </div>
              <div className="flex items-center gap-2">
                <Checkbox id="demo-check" />
                <Label htmlFor="demo-check">Pet friendly</Label>
              </div>
              <div className="flex items-center gap-2">
                <Switch id="demo-switch" />
                <Label htmlFor="demo-switch">Publish to website</Label>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-3 md:grid-cols-4">
              <StatTile label="Pipeline value" value={formatINRCompact(48500000000)} hint="Illustrative" />
              <StatTile label="Loading tile" />
              <div className="flex flex-col gap-2"><Skeleton className="h-4 w-full" /><Skeleton className="h-4 w-2/3" /></div>
              <div className="flex items-center gap-1"><Kbd>G</Kbd><Kbd>L</Kbd></div>
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Motion</CardTitle></CardHeader>
          <CardContent className="grid grid-cols-2 gap-3 md:grid-cols-6">
            {DURATIONS.map((d) => (
              <button
                key={d}
                type="button"
                className="rounded-sm border border-border bg-surface p-3 text-left text-ui transition-transform ease-(--ease-out) hover:translate-x-1 active:scale-[0.97]"
                style={{ transitionDuration: `var(--duration-${d})` }}
              >
                <span className="block font-medium">{d}</span>
                <span className="text-caption text-fg-muted">hover me</span>
              </button>
            ))}
          </CardContent>
        </Card>

        <Card>
          <CardHeader><CardTitle>Empty state</CardTitle></CardHeader>
          <CardContent>
            <EmptyState title="No listings yet" description="Add your first listing and it can go live on the website in one click." action={<Button>New listing</Button>} />
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
