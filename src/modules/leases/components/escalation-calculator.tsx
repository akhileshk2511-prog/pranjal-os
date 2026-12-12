'use client';
import { useState } from 'react';
import { formatINR, parseINR } from '@/lib/format';
import { EscalationTable } from './escalation-table';
import { inputCls } from './pickers';

export function EscalationCalculator({ rentPaise, pct, every, months }: { rentPaise: number; pct: number | null; every: number | null; months: number }) {
  const [rent, setRent] = useState(String(rentPaise / 100));
  const [p, setP] = useState(String(pct ?? 5));
  const [e, setE] = useState(String(every ?? 12));
  const [m, setM] = useState(String(Math.max(months, 36)));
  const r = parseINR(rent) ?? 0;
  const mm = Math.min(Math.max(Number(m) || 0, 1), 120);
  return (
    <div className="flex flex-col gap-3" data-testid="escalation-calculator">
      <div className="grid grid-cols-2 gap-2">
        <label className="flex flex-col gap-1 text-ui-sm">
          <span>Starting rent</span>
          <input className={inputCls} inputMode="decimal" value={rent} onChange={(x) => setRent(x.target.value)} aria-label="Starting rent" />
        </label>
        <label className="flex flex-col gap-1 text-ui-sm">
          <span>Increase (%)</span>
          <input className={inputCls} inputMode="decimal" value={p} onChange={(x) => setP(x.target.value)} aria-label="Increase percent" data-testid="calc-pct" />
        </label>
        <label className="flex flex-col gap-1 text-ui-sm">
          <span>Every (months)</span>
          <input className={inputCls} inputMode="numeric" value={e} onChange={(x) => setE(x.target.value)} aria-label="Every months" />
        </label>
        <label className="flex flex-col gap-1 text-ui-sm">
          <span>Over (months)</span>
          <input className={inputCls} inputMode="numeric" value={m} onChange={(x) => setM(x.target.value)} aria-label="Over months" />
        </label>
      </div>
      {r ? <EscalationTable rentPaise={r} pct={Number(p) || null} every={Number(e) || null} months={mm} /> : <p className="text-ui text-fg-muted">Enter a rent like {formatINR(6500000)}.</p>}
    </div>
  );
}
