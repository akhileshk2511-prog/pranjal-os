'use client';
// Partner registers a client. The answer (protected, already yours, or duplicate) shows right under the form.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { toast } from 'sonner';
import { Button } from '@/components/ui/button';
import { Checkbox } from '@/components/ui/checkbox';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Textarea } from '@/components/ui/textarea';
import { formatDate } from '@/lib/format';
import { registerClient } from '../actions';
import type { RegisterResult } from '../register';

const selectCls = 'h-11 w-full rounded-sm border border-border bg-surface px-3 text-ui';

export function RegisterForm({ projects, defaultListing }: { projects: { id: string; name: string }[]; defaultListing?: string }) {
  const router = useRouter();
  const [pending, start] = React.useTransition();
  const [errors, setErrors] = React.useState<Record<string, string[]>>({});
  const [result, setResult] = React.useState<RegisterResult | null>(null);
  const [consent, setConsent] = React.useState(false);
  const formRef = React.useRef<HTMLFormElement>(null);

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const f = new FormData(e.currentTarget);
    start(async () => {
      const r = await registerClient({
        name: String(f.get('name') ?? ''),
        phone: String(f.get('phone') ?? ''),
        email: String(f.get('email') ?? ''),
        projectId: String(f.get('projectId') ?? ''),
        listingCode: String(f.get('listingCode') ?? ''),
        intent: String(f.get('intent') ?? 'buy') as 'buy' | 'rent' | 'invest',
        note: String(f.get('note') ?? '') || undefined,
        consent: consent as true,
      });
      if (!r.ok) {
        setErrors(r.fieldErrors ?? {});
        toast.error(r.error);
        return;
      }
      setErrors({});
      setResult(r.data);
      if (r.data.status === 'accepted') {
        formRef.current?.reset();
        setConsent(false);
        toast.success(`Client registered as ${r.data.leadCode}`);
      }
      router.refresh();
    });
  }

  const err = (k: string) => (errors[k] ? <p className="text-caption text-danger-text">{errors[k]![0]}</p> : null);

  return (
    <div className="space-y-3">
      <form ref={formRef} onSubmit={submit} className="space-y-3 rounded-md border border-border bg-surface p-4" data-testid="register-form">
        <div className="space-y-1">
          <Label htmlFor="p-name">Client name</Label>
          <Input id="p-name" name="name" required minLength={2} maxLength={120} autoComplete="off" aria-invalid={!!errors.name} />
          {err('name')}
        </div>
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1">
            <Label htmlFor="p-phone">Client mobile</Label>
            <Input id="p-phone" name="phone" type="tel" inputMode="tel" required placeholder="98XXXXXXXX" autoComplete="off" aria-invalid={!!errors.phone} />
            {err('phone')}
          </div>
          <div className="space-y-1">
            <Label htmlFor="p-email">Email (optional)</Label>
            <Input id="p-email" name="email" type="email" autoComplete="off" />
            {err('email')}
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-3">
          <div className="space-y-1">
            <Label htmlFor="p-intent">Looking to</Label>
            <select id="p-intent" name="intent" className={selectCls} defaultValue="buy">
              <option value="buy">Buy</option>
              <option value="rent">Rent</option>
              <option value="invest">Invest</option>
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="p-project">Project (optional)</Label>
            <select id="p-project" name="projectId" className={selectCls} defaultValue="">
              <option value="">Any</option>
              {projects.map((p) => (
                <option key={p.id} value={p.id}>
                  {p.name}
                </option>
              ))}
            </select>
          </div>
          <div className="space-y-1">
            <Label htmlFor="p-listing">Listing code (optional)</Label>
            <Input id="p-listing" name="listingCode" defaultValue={defaultListing} placeholder="PP-R-1042" maxLength={40} aria-invalid={!!errors.listingCode} />
          </div>
        </div>
        <div className="space-y-1">
          <Label htmlFor="p-note">Note (optional)</Label>
          <Textarea id="p-note" name="note" rows={2} maxLength={500} placeholder="Budget, preferred area, timing" />
        </div>
        <label className="flex items-start gap-2 text-ui">
          <Checkbox checked={consent} onCheckedChange={(v) => setConsent(v === true)} aria-label="Client agreed to be contacted" data-testid="register-consent" />
          <span>The client agreed to be contacted by Pranjal Properties about property options.</span>
        </label>
        {err('consent')}
        <Button type="submit" disabled={pending} className="w-full" data-testid="register-submit">
          {pending ? 'Checking' : 'Register client'}
        </Button>
      </form>
      {result ? <ResultNote r={result} /> : null}
    </div>
  );
}

function ResultNote({ r }: { r: RegisterResult }) {
  if (r.status === 'accepted')
    return (
      <p className="rounded-md bg-success/10 p-3 text-ui text-success-text" role="status" data-testid="register-result" data-status="accepted">
        Registered. This client is protected for you until {formatDate(r.protectionUntil)}.
      </p>
    );
  if (r.status === 'already_yours')
    return (
      <p className="rounded-md bg-info/10 p-3 text-ui text-info-text" role="status" data-testid="register-result" data-status="already_yours">
        You already registered this client{r.protectionUntil ? `, protected until ${formatDate(r.protectionUntil)}` : ''}.
      </p>
    );
  return (
    <p className="rounded-md bg-warning/10 p-3 text-ui text-warning-text" role="status" data-testid="register-result" data-status="duplicate">
      {r.reason === 'other_partner'
        ? 'Another partner registered this client first, so we cannot add them for you. Talk to your relationship manager if you think this is wrong.'
        : 'This client is already in touch with us directly, so we cannot add them as your client. Talk to your relationship manager if you think this is wrong.'}
    </p>
  );
}
