'use client';
// Portal sign in: phone, then a 6 digit code. Big touch targets, numeric keyboards, autofill of SMS codes.
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';
import { requestPortalCode, verifyPortalCode } from '../auth/actions';

const inputCls =
  'h-12 w-full rounded-md border border-border bg-surface px-4 text-body-lg text-fg placeholder:text-fg-muted/70 focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-ring';

export function PortalLoginForm({ next }: { next: string | null }) {
  const router = useRouter();
  const [phone, setPhone] = React.useState('');
  const [code, setCode] = React.useState('');
  const [step, setStep] = React.useState<'phone' | 'code'>('phone');
  const [devCode, setDevCode] = React.useState<string | null>(null);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const codeRef = React.useRef<HTMLInputElement>(null);

  async function send(e?: React.FormEvent) {
    e?.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await requestPortalCode(phone);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      setDevCode(r.devCode ?? null);
      setStep('code');
      setTimeout(() => codeRef.current?.focus(), 0);
    } finally {
      setBusy(false);
    }
  }

  async function verify(e: React.FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const r = await verifyPortalCode(phone, code, next);
      if (!r.ok) {
        setError(r.error);
        return;
      }
      router.replace(r.to);
    } finally {
      setBusy(false);
    }
  }

  return step === 'phone' ? (
    <form onSubmit={send} className="space-y-4" data-testid="portal-login-phone">
      <label className="block space-y-1.5">
        <span className="text-ui font-medium">Mobile number</span>
        <div className="flex items-center gap-2">
          <span className="text-body-lg text-fg-muted">+91</span>
          <input
            className={inputCls}
            inputMode="numeric"
            autoComplete="tel-national"
            placeholder="98XXX XXXXX"
            maxLength={14}
            value={phone}
            onChange={(e) => setPhone(e.target.value)}
            required
            aria-describedby="portal-phone-help"
            autoFocus
          />
        </div>
        <span id="portal-phone-help" className="block text-caption text-fg-muted">
          Use the number you gave us. We will send a 6 digit code by SMS.
        </span>
      </label>
      {error ? (
        <p role="alert" className="text-ui text-danger-text" data-testid="portal-login-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="h-12 w-full" disabled={busy}>
        {busy ? 'Sending...' : 'Send code'}
      </Button>
    </form>
  ) : (
    <form onSubmit={verify} className="space-y-4" data-testid="portal-login-code">
      <p className="text-ui text-fg-muted">
        If this number is on our records, a code is on its way to +91 {phone.replace(/\D/g, '').slice(-10)}.{' '}
        <button type="button" className="text-primary underline-offset-4 hover:underline" onClick={() => { setStep('phone'); setCode(''); setError(null); }}>
          Change number
        </button>
      </p>
      {devCode ? (
        <p className="rounded-md bg-warning/10 px-3 py-2 text-caption text-warning-text" data-testid="portal-dev-code">
          Test mode, no SMS was sent. Your code is <strong className="tabular-nums">{devCode}</strong>
        </p>
      ) : null}
      <label className="block space-y-1.5">
        <span className="text-ui font-medium">6 digit code</span>
        <input
          ref={codeRef}
          className={`${inputCls} tracking-[0.4em] tabular-nums`}
          inputMode="numeric"
          autoComplete="one-time-code"
          pattern="\d{6}"
          maxLength={6}
          value={code}
          onChange={(e) => setCode(e.target.value.replace(/\D/g, ''))}
          required
        />
      </label>
      {error ? (
        <p role="alert" className="text-ui text-danger-text" data-testid="portal-login-error">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="h-12 w-full" disabled={busy || code.length !== 6}>
        {busy ? 'Checking...' : 'Sign in'}
      </Button>
      <button type="button" className="block w-full text-center text-ui text-primary underline-offset-4 hover:underline disabled:opacity-50" onClick={() => send()} disabled={busy}>
        Send a new code
      </button>
    </form>
  );
}
