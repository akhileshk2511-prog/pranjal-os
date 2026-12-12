'use client';
// Visitor check-in for the kiosk tablet and the door QR page. One screen, big touch targets, chips instead of
// typing. Kiosk: idle reset after 60 s, thank-you screen resets itself, offline queue in IndexedDB.
import * as React from 'react';
import { CheckCircle2, CloudOff, Maximize, MessageCircle, RotateCcw } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';
import { BHK_CHIPS, BUDGET_CHIPS, INTENT_CHIPS, bhkApplies, budgetKindFor, type BhkChip, type BudgetChip, type IntentChip } from '../chips';
import type { PublicWalkInResult } from '../http';
import { enqueue, flush, isNetworkError, pending, queueAvailable } from '../offline-queue';
import { chipLabel, fill, KIOSK_COPY, KIOSK_LANGS, type KioskLang } from '../kiosk-i18n';
import { Chip, ChipGroup, clientUuid } from './chip';

export interface CheckInFormProps {
  mode: 'kiosk' | 'qr';
  endpoint: string;
  otpEndpoint?: string | null;
  areas: { id: string; name: string }[];
  orgName: string;
  branchName: string | null;
  /** Kiosk: reset an abandoned form after this long without a touch. */
  idleMs?: number;
  /** Kiosk: go back to a fresh form this long after the thank-you screen. */
  doneMs?: number;
}

type Phase = { kind: 'form' } | { kind: 'done'; result: PublicWalkInResult; firstName: string } | { kind: 'queued'; firstName: string };

const inputCls =
  'w-full rounded-md border border-border bg-surface px-4 text-fg placeholder:text-fg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring';

export function CheckInForm({ mode, endpoint, otpEndpoint, areas, orgName, branchName, idleMs = 60_000, doneMs = 20_000 }: CheckInFormProps) {
  const kiosk = mode === 'kiosk';
  // Generated on first submit (not during render, so prerendering stays deterministic); kept across retries.
  const idRef = React.useRef<string | null>(null);
  const [name, setName] = React.useState('');
  const [phone, setPhone] = React.useState('');
  const [intent, setIntent] = React.useState<IntentChip | null>(null);
  const [bhk, setBhk] = React.useState<BhkChip[]>([]);
  const [budget, setBudget] = React.useState<BudgetChip | null>(null);
  const [picked, setPicked] = React.useState<string[]>([]);
  const [consent, setConsent] = React.useState(false);
  const [marketing, setMarketing] = React.useState(false);
  const [otp, setOtp] = React.useState('');
  const [otpSent, setOtpSent] = React.useState<{ devCode?: string } | null>(null);
  const [errors, setErrors] = React.useState<Record<string, string>>({});
  const [formError, setFormError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const [phase, setPhase] = React.useState<Phase>({ kind: 'form' });
  const [waiting, setWaiting] = React.useState(0);
  const [online, setOnline] = React.useState(true);
  const [lang, setLang] = React.useState<KioskLang>('en');
  const t = KIOSK_COPY[lang];

  const dirty = !!(name || phone || intent || consent);

  const reset = React.useCallback(() => {
    idRef.current = null;
    setName('');
    setPhone('');
    setIntent(null);
    setBhk([]);
    setBudget(null);
    setPicked([]);
    setConsent(false);
    setMarketing(false);
    setOtp('');
    setOtpSent(null);
    setErrors({});
    setFormError(null);
    setPhase({ kind: 'form' });
    setLang('en');
  }, []);

  // ---- idle reset (kiosk): any touch or key restarts the clock
  const lastTouch = React.useRef(0);
  React.useEffect(() => {
    if (!kiosk) return;
    lastTouch.current = Date.now();
    const touch = () => {
      lastTouch.current = Date.now();
    };
    const evs = ['pointerdown', 'keydown', 'input'] as const;
    evs.forEach((e) => window.addEventListener(e, touch, { passive: true }));
    const t = window.setInterval(() => {
      const idle = Date.now() - lastTouch.current;
      if (phase.kind !== 'form' ? idle >= doneMs : dirty && idle >= idleMs) reset();
    }, 1000);
    return () => {
      evs.forEach((e) => window.removeEventListener(e, touch));
      window.clearInterval(t);
    };
  }, [kiosk, dirty, phase.kind, idleMs, doneMs, reset]);

  // ---- offline queue sync (kiosk)
  React.useEffect(() => {
    if (!kiosk || !queueAvailable()) return;
    let alive = true;
    const sync = async () => {
      const n = await flush().catch(() => -1);
      if (alive && n >= 0) setWaiting(n);
    };
    const up = () => {
      setOnline(true);
      void sync();
    };
    const down = () => setOnline(false);
    window.addEventListener('online', up);
    window.addEventListener('offline', down);
    void pending().then((p) => alive && setWaiting(p.length));
    void sync();
    const t = window.setInterval(sync, 20_000);
    return () => {
      alive = false;
      window.removeEventListener('online', up);
      window.removeEventListener('offline', down);
      window.clearInterval(t);
    };
  }, [kiosk]);

  const pickIntent = (id: IntentChip) => {
    setIntent(id);
    if (!bhkApplies(id)) setBhk([]);
    if (budgetKindFor(id) !== (intent ? budgetKindFor(intent) : null)) setBudget(null);
  };
  const toggle = <T,>(list: T[], v: T) => (list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  const sendOtp = async () => {
    if (!otpEndpoint) return;
    setErrors({});
    const res = await fetch(otpEndpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ phone }) });
    const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string; devCode?: string };
    if (!res.ok || !j.ok) {
      setErrors({ phone: j.error ?? t.errSendCode });
      return;
    }
    setOtpSent({ devCode: j.devCode });
  };

  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    const errs: Record<string, string> = {};
    if (name.trim().length < 2) errs.name = t.errName;
    if (!/^[6-9]\d{9}$/.test(phone.replace(/\D/g, '').slice(-10)) || phone.replace(/\D/g, '').length < 10) errs.phone = t.errPhone;
    if (!intent) errs.intent = t.errIntent;
    if (!consent) errs.consent = t.errConsent;
    if (otpEndpoint && !/^\d{6}$/.test(otp)) errs.otp = otpSent ? t.errCode : t.errCodeFirst;
    setErrors(errs);
    if (Object.keys(errs).length) {
      setFormError(t.errFields);
      return;
    }
    setFormError(null);
    const clientId = (idRef.current ??= clientUuid());
    const body: Record<string, unknown> = {
      clientId,
      name: name.trim(),
      phone,
      chips: { intent, bhk, budget: budget ?? undefined, areas: picked },
      consent: true,
      marketing,
      lang,
      capturedAt: new Date().toISOString(),
      ...(otpEndpoint ? { otp } : {}),
    };
    const firstName = name.trim().split(/\s+/)[0] ?? name;
    setBusy(true);
    try {
      if (kiosk && typeof navigator !== 'undefined' && navigator.onLine === false && queueAvailable()) {
        await enqueue({ clientId, endpoint, body });
        setWaiting((n) => n + 1);
        setPhase({ kind: 'queued', firstName });
        return;
      }
      const res = await fetch(endpoint, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(body), credentials: 'same-origin' });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; data?: PublicWalkInResult; error?: string; fieldErrors?: Record<string, string> };
      if (res.ok && j.ok && j.data) {
        setPhase({ kind: 'done', result: j.data, firstName });
        return;
      }
      if (kiosk && res.status >= 500 && queueAvailable()) {
        await enqueue({ clientId, endpoint, body });
        setWaiting((n) => n + 1);
        setPhase({ kind: 'queued', firstName });
        return;
      }
      setErrors(j.fieldErrors ?? {});
      setFormError(j.error ?? t.errCheckIn);
    } catch (err) {
      if (kiosk && isNetworkError(err) && queueAvailable()) {
        await enqueue({ clientId, endpoint, body });
        setWaiting((n) => n + 1);
        setPhase({ kind: 'queued', firstName });
      } else {
        setFormError(t.errOffline);
      }
    } finally {
      setBusy(false);
    }
  };

  const big = kiosk;
  const budgetKind = intent ? budgetKindFor(intent) : null;

  const header = (
    <header className="flex items-center justify-between gap-3">
      <div>
        <p className="text-ui-sm font-medium uppercase tracking-wide text-brand-700 dark:text-brand-300">{branchName ?? orgName}</p>
        <h1 className={cn('font-display font-bold text-fg', big ? 'text-display' : 'text-h1')}>{fill(t.welcome, { org: orgName })}</h1>
      </div>
      <div className="flex items-center gap-2">
        <div role="group" aria-label={t.language} className="flex rounded-full border border-border p-0.5" data-testid="kiosk-lang">
          {KIOSK_LANGS.map((l) => (
            <button
              key={l.id}
              type="button"
              lang={l.id}
              aria-pressed={lang === l.id}
              onClick={() => setLang(l.id)}
              className={cn('min-h-11 rounded-full px-3 text-ui font-medium', lang === l.id ? 'bg-brand-600 text-white' : 'text-fg-muted')}
            >
              {l.label}
            </button>
          ))}
        </div>
      {kiosk ? (
        <div className="flex items-center gap-2">
          {!online || waiting > 0 ? (
            <span className="inline-flex items-center gap-1.5 rounded-full bg-warning/15 px-3 py-1 text-ui-sm text-warning-text" data-testid="kiosk-queue">
              <CloudOff className="size-4" aria-hidden /> {waiting > 0 ? fill(t.waiting, { n: waiting }) : t.offline}
            </span>
          ) : null}
          <Button variant="ghost" size="icon" aria-label={t.fullScreen} onClick={() => void document.documentElement.requestFullscreen?.().catch(() => {})}>
            <Maximize aria-hidden />
          </Button>
        </div>
      ) : null}
      </div>
    </header>
  );

  if (phase.kind !== 'form') {
    const done = phase.kind === 'done' ? phase.result : null;
    return (
      <div className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8" data-testid="checkin-done" lang={lang}>
        {header}
        <div className="flex flex-col items-start gap-4 rounded-lg border border-border bg-surface p-6 shadow-xs">
          <CheckCircle2 className="size-12 text-success" aria-hidden />
          <h2 className={cn('font-display font-bold text-fg', big ? 'text-h1' : 'text-h2')}>{fill(t.thanks, { name: phase.firstName })}</h2>
          {done ? (
            <p className="text-body-lg text-fg" data-testid="checkin-agent">
              {done.agentName ? fill(t.agentMeets, { agent: done.agentName }) : t.teamMeets}
              {done.returning ? t.again : ''}
            </p>
          ) : (
            <p className="text-body-lg text-fg" data-testid="checkin-queued">
              {t.queued}
            </p>
          )}
          {done && done.matches.length ? (
            <div className="w-full">
              <p className="mb-2 flex items-center gap-2 text-body font-medium text-fg">
                <MessageCircle className="size-5 text-success" aria-hidden />
                {done.whatsappSent ? t.sentWa : t.fits}
              </p>
              <ol className="flex flex-col gap-2" data-testid="checkin-matches">
                {done.matches.map((m) => (
                  <li key={m.code} className="rounded-md border border-border px-4 py-3">
                    <span className="block font-medium text-fg">{m.title}</span>
                    <span className="text-ui text-fg-muted">
                      {m.priceLabel} · {m.code}
                    </span>
                  </li>
                ))}
              </ol>
            </div>
          ) : null}
          {kiosk ? (
            <Button size="lg" className="mt-2 min-h-14 px-8 text-body-lg" onClick={reset} data-testid="checkin-next">
              <RotateCcw aria-hidden /> {t.next}
            </Button>
          ) : null}
        </div>
      </div>
    );
  }

  return (
    <form onSubmit={submit} noValidate lang={lang} className="mx-auto flex w-full max-w-3xl flex-col gap-6 px-5 py-8" data-testid="checkin-form">
      {header}
      <p className="text-body-lg text-fg-muted">{t.intro}</p>

      <div className="grid gap-4 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5">
          <span className="text-ui font-semibold text-fg-muted">{t.name}</span>
          <input
            name="name"
            autoComplete="name"
            value={name}
            onChange={(e) => setName(e.target.value)}
            aria-invalid={!!errors.name}
            className={cn(inputCls, big ? 'h-16 text-body-lg' : 'h-12 text-body')}
          />
          {errors.name ? <span className="text-ui-sm text-danger-text">{errors.name}</span> : null}
        </label>
        <label className="flex flex-col gap-1.5">
          <span className="text-ui font-semibold text-fg-muted">{t.phone}</span>
          <input
            name="phone"
            type="tel"
            inputMode="numeric"
            autoComplete="tel-national"
            value={phone}
            onChange={(e) => setPhone(e.target.value.replace(/[^\d+ ]/g, '').slice(0, 15))}
            aria-invalid={!!errors.phone}
            className={cn(inputCls, big ? 'h-16 text-body-lg' : 'h-12 text-body')}
          />
          {errors.phone ? <span className="text-ui-sm text-danger-text">{errors.phone}</span> : null}
        </label>
      </div>

      {otpEndpoint ? (
        <div className="flex flex-wrap items-end gap-3">
          <Button type="button" variant="secondary" size="lg" onClick={() => void sendOtp()}>
            {otpSent ? t.sendAgain : t.sendCode}
          </Button>
          <label className="flex flex-col gap-1.5">
            <span className="text-ui font-semibold text-fg-muted">{t.code}</span>
            <input name="otp" inputMode="numeric" autoComplete="one-time-code" value={otp} onChange={(e) => setOtp(e.target.value.replace(/\D/g, '').slice(0, 6))} className={cn(inputCls, 'h-12 w-40 text-body')} />
          </label>
          {otpSent?.devCode ? <span className="text-ui-sm text-fg-muted" data-testid="otp-dev-code">{fill(t.testCode, { code: otpSent.devCode })}</span> : null}
          {errors.otp ? <span className="w-full text-ui-sm text-danger-text">{errors.otp}</span> : null}
        </div>
      ) : null}

      <ChipGroup id="ci-intent" label={t.hereTo}>
        {INTENT_CHIPS.map((c) => (
          <Chip key={c.id} size={big ? 'xl' : 'md'} pressed={intent === c.id} onToggle={() => pickIntent(c.id)} testId={`chip-intent-${c.id}`}>
            {chipLabel(lang, c.id, c.label)}
          </Chip>
        ))}
      </ChipGroup>
      {errors.intent ? <span className="-mt-4 text-ui-sm text-danger-text">{errors.intent}</span> : null}

      {intent && bhkApplies(intent) ? (
        <ChipGroup id="ci-bhk" label={t.size}>
          {BHK_CHIPS.map((c) => (
            <Chip key={c.id} size={big ? 'xl' : 'md'} pressed={bhk.includes(c.id)} onToggle={() => setBhk((b) => toggle(b, c.id))} testId={`chip-bhk-${c.id}`}>
              {chipLabel(lang, c.id, c.label)}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}

      {budgetKind ? (
        <ChipGroup id="ci-budget" label={budgetKind === 'rent' ? t.rent : t.budget}>
          {BUDGET_CHIPS[budgetKind].map((c) => (
            <Chip key={c.id} size={big ? 'xl' : 'md'} pressed={budget === c.id} onToggle={() => setBudget((b) => (b === c.id ? null : c.id))} testId={`chip-budget-${c.id}`}>
              {chipLabel(lang, c.id, c.label)}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}

      {intent ? (
        <ChipGroup id="ci-areas" label={t.areas}>
          {areas.map((a) => (
            <Chip key={a.id} size={big ? 'xl' : 'md'} pressed={picked.includes(a.id)} onToggle={() => setPicked((p) => (p.includes(a.id) ? p.filter((x) => x !== a.id) : p.length >= 6 ? p : [...p, a.id]))} testId={`chip-area-${a.name}`}>
              {a.name}
            </Chip>
          ))}
        </ChipGroup>
      ) : null}

      <div className="flex flex-col gap-3 rounded-md bg-neutral-50 p-4 dark:bg-surface-raised">
        <label className="flex items-start gap-3 text-body text-fg">
          <input type="checkbox" name="consent" checked={consent} onChange={(e) => setConsent(e.target.checked)} className="mt-1 size-6 shrink-0 accent-brand-600" aria-invalid={!!errors.consent} />
          <span>{t.consent}</span>
        </label>
        {errors.consent ? <span className="text-ui-sm text-danger-text">{errors.consent}</span> : null}
        <label className="flex items-start gap-3 text-body text-fg-muted">
          <input type="checkbox" name="marketing" checked={marketing} onChange={(e) => setMarketing(e.target.checked)} className="mt-1 size-6 shrink-0 accent-brand-600" />
          <span>{t.marketing}</span>
        </label>
      </div>

      {formError ? (
        <p role="alert" className="text-body text-danger-text" data-testid="checkin-error">
          {formError}
        </p>
      ) : null}

      {!kiosk ? <input type="text" name="website" tabIndex={-1} autoComplete="off" aria-hidden className="hidden" /> : null}

      <Button type="submit" size="lg" disabled={busy} className={cn('w-full', big ? 'min-h-16 text-h3' : 'min-h-12 text-body-lg')} data-testid="checkin-submit">
        {busy ? t.checkingIn : t.checkIn}
      </Button>
    </form>
  );
}
