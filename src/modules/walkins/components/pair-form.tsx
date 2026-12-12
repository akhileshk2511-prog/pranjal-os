'use client';
import * as React from 'react';
import { useRouter } from 'next/navigation';
import { Button } from '@/components/ui/button';

export function PairForm({ initialCode }: { initialCode: string }) {
  const router = useRouter();
  const [code, setCode] = React.useState(initialCode);
  const [error, setError] = React.useState<string | null>(null);
  const [busy, setBusy] = React.useState(false);
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    try {
      const res = await fetch('/api/kiosk/pair', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ code }) });
      const j = (await res.json().catch(() => ({}))) as { ok?: boolean; error?: string };
      if (res.ok && j.ok) {
        router.replace('/kiosk');
        router.refresh();
        return;
      }
      setError(j.error ?? 'Could not pair this tablet.');
    } catch {
      setError('No connection. Check the Wi-Fi and try again.');
    } finally {
      setBusy(false);
    }
  };
  return (
    <form onSubmit={submit} className="flex flex-col gap-4" data-testid="pair-form">
      <label className="flex flex-col gap-1.5">
        <span className="text-ui font-semibold text-fg-muted">Pairing code</span>
        <input
          name="code"
          value={code}
          onChange={(e) => setCode(e.target.value.toUpperCase())}
          placeholder="K7M4-Q2PX"
          autoCapitalize="characters"
          autoComplete="off"
          className="h-16 rounded-md border border-border bg-surface px-4 font-mono text-h2 tracking-widest focus-visible:outline-2 focus-visible:outline-ring"
        />
      </label>
      {error ? (
        <p role="alert" className="text-body text-danger-text">
          {error}
        </p>
      ) : null}
      <Button type="submit" size="lg" className="min-h-14 text-body-lg" disabled={busy || code.replace(/[^A-Z0-9]/gi, '').length < 8}>
        {busy ? 'Pairing' : 'Pair this tablet'}
      </Button>
    </form>
  );
}
