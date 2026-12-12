'use client';
// Live unit grid for one project: tower tabs, status and BHK filters, a floor by unit grid, hold countdowns,
// who-is-looking presence, and a side panel to hold, extend, release or change a unit's status.
// Up to a few hundred cells per tower render as plain buttons (memoised), which paints in well under 100 ms.
import * as React from 'react';
import { useRouter, useSearchParams } from 'next/navigation';
import { Avatar, AvatarFallback, AvatarImage, initials } from '@/components/ui/avatar';
import { Badge } from '@/components/ui/badge';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import type { PresenceMember, RealtimeEvent } from '@/integrations/realtime/types';
import { usePresence, useRealtime } from '@/lib/realtime/client';
import { cn } from '@/lib/utils';
import type { GridUnitDTO, InventoryDTO } from '@/modules/projects/types';
import { focusUnit, sweepExpired } from '../actions';
import type { UnitChange } from '../core';
import { absorption, buildGrid, effectiveStatus, statusCounts, UNIT_STATUS_LABEL, UNIT_STATUSES, type UnitStatus } from '../service';
import { Countdown, serverNow, setServerTime, useTick } from './countdown';
import { STATUS_CELL, STATUS_DOT } from './status-style';
import { UnitPanel } from './unit-panel';

export interface InventoryBoardProps {
  data: InventoryDTO;
  orgId: string;
  me: { id: string; name: string };
  canHold: boolean;
  canManage: boolean;
  holdMaxMin: number;
}

type Focus = Record<string, { userId: string; name: string; unitId: string }>;

function merge(units: GridUnitDTO[], changes: UnitChange[]): GridUnitDTO[] {
  const byId = new Map(changes.map((c) => [c.id, c]));
  let touched = false;
  const next = units.map((u) => {
    const c = byId.get(u.id);
    if (!c || c.version < u.version) return u;
    touched = true;
    return { ...u, status: c.status, holdExpiresAt: c.holdExpiresAt, holdByUserId: c.holdByUserId, holdByName: c.holdByName, version: c.version };
  });
  return touched ? next : units;
}

export function InventoryBoard({ data, orgId, me, canHold, canManage, holdMaxMin }: InventoryBoardProps) {
  const router = useRouter();
  const params = useSearchParams();
  React.useEffect(() => setServerTime(data.at), [data.at]);
  const [units, setUnits] = React.useState(data.units);
  const [seen, setSeen] = React.useState(data.units);
  if (seen !== data.units) {
    setSeen(data.units);
    setUnits(data.units);
  }
  const [towerId, setTowerId] = React.useState<string>(() => {
    const u = params.get('unit');
    return (u && data.units.find((x) => x.id === u)?.towerId) || data.towers[0]?.id || '';
  });
  const [statusFilter, setStatusFilter] = React.useState<UnitStatus | null>(null);
  const [bhkFilter, setBhkFilter] = React.useState<number | null>(null);
  const [openId, setOpenId] = React.useState<string | null>(params.get('unit'));
  const [members, setMembers] = React.useState<PresenceMember[]>([]);
  const [focus, setFocus] = React.useState<Focus>({});
  useTick(); // re-evaluate expired holds every second (cheap: only status reads)

  const topic = `org:${orgId}:project:${data.project.id}` as const;
  useRealtime(topic, (e: RealtimeEvent) => {
    if (e.event === 'units.changed') setUnits((prev) => merge(prev, (e.data as { units: UnitChange[] }).units));
    if (e.event === 'unit.focus') {
      const f = e.data as { userId: string; name: string; unitId: string | null };
      if (f.userId === me.id) return;
      setFocus((prev) => {
        const next = { ...prev };
        if (f.unitId) next[f.userId] = { userId: f.userId, name: f.name, unitId: f.unitId };
        else delete next[f.userId];
        return next;
      });
    }
  });
  usePresence(`presence:project:${data.project.id}`, (m) => {
    const list = (m as PresenceMember[]).filter((x) => x.userId !== me.id);
    setMembers(list);
    setFocus((prev) => Object.fromEntries(Object.entries(prev).filter(([uid]) => list.some((x) => x.userId === uid))));
  });

  const open = React.useCallback(
    (id: string | null) => {
      setOpenId(id);
      void focusUnit(data.project.id, id);
      const sp = new URLSearchParams(params.toString());
      if (id) sp.set('unit', id);
      else sp.delete('unit');
      window.history.replaceState(null, '', `?${sp.toString()}`);
    },
    [data.project.id, params],
  );
  React.useEffect(() => () => void focusUnit(data.project.id, null), [data.project.id]);

  const now = serverNow();
  const counts = statusCounts(units, now);
  // A countdown hit zero on this screen: ask the server to release it now (the expiry job is the backstop).
  const expiredHeld = units.some((u) => u.status === 'hold' && u.holdExpiresAt && new Date(u.holdExpiresAt) <= now);
  const lastSweep = React.useRef(0);
  React.useEffect(() => {
    if (!expiredHeld || Date.now() - lastSweep.current < 5000) return;
    lastSweep.current = Date.now();
    void sweepExpired(data.project.id);
  }, [expiredHeld, data.project.id]);
  const towerUnits = React.useMemo(() => units.filter((u) => u.towerId === towerId), [units, towerId]);
  const grid = React.useMemo(() => buildGrid(towerUnits), [towerUnits]);
  const bhks = React.useMemo(() => [...new Set(units.map((u) => u.bhk).filter((b): b is number => b !== null))].sort(), [units]);
  const focusByUnit = React.useMemo(() => {
    const m = new Map<string, string[]>();
    for (const f of Object.values(focus)) m.set(f.unitId, [...(m.get(f.unitId) ?? []), f.name]);
    return m;
  }, [focus]);
  const tower = data.towers.find((t) => t.id === towerId);
  const selected = openId ? units.find((u) => u.id === openId) ?? null : null;

  return (
    <div className="flex flex-col gap-4">
      <div className="flex flex-wrap items-center gap-2" data-testid="inventory-stats">
        {UNIT_STATUSES.map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatusFilter((cur) => (cur === s ? null : s))}
            aria-pressed={statusFilter === s}
            className={cn('flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-caption', statusFilter === s ? 'border-primary bg-brand-50 text-brand-800' : 'border-border text-fg-muted hover:text-fg')}
            data-testid={`count-${s}`}
          >
            <span className={cn('size-2.5 rounded-full', STATUS_DOT[s])} aria-hidden />
            {UNIT_STATUS_LABEL[s]} <span className="font-semibold tabular-nums text-fg">{counts[s]}</span>
          </button>
        ))}
        <Badge variant="brand">{absorption(counts)}% sold or booked</Badge>
        <div className="ml-auto flex items-center gap-2">
          <PresenceStack members={members} />
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2">
        <nav className="flex rounded-sm border border-border p-0.5 text-ui" aria-label="Towers">
          {data.towers.map((t) => (
            <button key={t.id} type="button" onClick={() => setTowerId(t.id)} aria-current={t.id === towerId ? 'page' : undefined} className={cn('rounded-xs px-3 py-1', t.id === towerId ? 'bg-primary text-primary-fg' : 'text-fg-muted hover:text-fg')}>
              {t.name}
            </button>
          ))}
        </nav>
        {bhks.length > 1 && (
          <div className="flex items-center gap-1 text-caption" role="group" aria-label="Filter by BHK">
            {bhks.map((b) => (
              <button key={b} type="button" aria-pressed={bhkFilter === b} onClick={() => setBhkFilter((c) => (c === b ? null : b))} className={cn('rounded-full border px-2.5 py-1', bhkFilter === b ? 'border-primary bg-brand-50 text-brand-800' : 'border-border text-fg-muted')}>
                {b} BHK
              </button>
            ))}
          </div>
        )}
        {tower && (
          <p className="text-caption text-fg-muted">
            {tower.floorsCount} floors{tower.reraNumber ? `, RERA ${tower.reraNumber}` : ''}{tower.constructionStage ? `, ${tower.constructionStage}` : ''}
          </p>
        )}
      </div>

      <div className="overflow-x-auto rounded-lg border border-border bg-surface p-2" data-testid="unit-grid">
        <table className="border-separate border-spacing-1">
          <tbody>
            {grid.map((row) => (
              <tr key={row.floor}>
                <th scope="row" className="sticky left-0 z-10 bg-surface pr-2 text-right text-caption font-medium text-fg-muted tabular-nums">
                  {row.floor}
                </th>
                {row.units.map((u) => {
                  const s = effectiveStatus(u, now);
                  const dim = (statusFilter !== null && s !== statusFilter) || (bhkFilter !== null && u.bhk !== bhkFilter);
                  return (
                    <td key={u.id} className="p-0">
                      <UnitCell unit={u} status={s} dim={dim} selected={u.id === openId} viewers={focusByUnit.get(u.id)} onOpen={open} mine={u.holdByUserId === me.id} />
                    </td>
                  );
                })}
              </tr>
            ))}
          </tbody>
        </table>
        {!grid.length && <p className="p-6 text-center text-ui text-fg-muted">No units in this tower yet.</p>}
      </div>

      <UnitPanel
        key={selected?.id ?? 'none'}
        unit={selected}
        onClose={() => open(null)}
        onChanged={(c) => setUnits((prev) => merge(prev, [c]))}
        meId={me.id}
        canHold={canHold}
        canManage={canManage}
        holdMaxMin={holdMaxMin}
        viewers={selected ? focusByUnit.get(selected.id) : undefined}
        onRefresh={() => router.refresh()}
      />
    </div>
  );
}

const UnitCell = React.memo(function UnitCell({
  unit,
  status,
  dim,
  selected,
  viewers,
  onOpen,
  mine,
}: {
  unit: GridUnitDTO;
  status: UnitStatus;
  dim: boolean;
  selected: boolean;
  viewers?: string[];
  onOpen: (id: string) => void;
  mine: boolean;
}) {
  const label = `Unit ${unit.unitNumber}, ${unit.unitType ?? ''} ${unit.carpetSqft ? `${unit.carpetSqft} sq ft carpet` : ''}, ${UNIT_STATUS_LABEL[status]}${status === 'hold' && unit.holdByName ? ` by ${unit.holdByName}` : ''}`;
  return (
    <button
      type="button"
      onClick={() => onOpen(unit.id)}
      aria-label={label}
      title={label}
      data-unit={unit.unitNumber}
      data-status={status}
      className={cn(
        'relative flex h-12 w-[4.5rem] flex-col items-center justify-center rounded-sm border text-caption leading-tight transition-opacity',
        STATUS_CELL[status],
        dim && 'opacity-25',
        selected && 'ring-2 ring-primary ring-offset-1',
        mine && status === 'hold' && 'border-2',
      )}
    >
      <span className="font-semibold tabular-nums">{unit.unitNumber}</span>
      {status === 'hold' && unit.holdExpiresAt ? (
        <Countdown until={unit.holdExpiresAt} className="text-[10px] tabular-nums" />
      ) : (
        <span className="text-[10px] opacity-80">{unit.unitType ?? (unit.bhk ? `${unit.bhk} BHK` : '')}</span>
      )}
      {viewers?.length ? (
        <span className="absolute -top-1.5 -right-1.5 flex size-4 items-center justify-center rounded-full bg-primary text-[8px] font-bold text-primary-fg" aria-label={`${viewers.join(', ')} looking`} data-testid="unit-viewer">
          {initials(viewers[0]!)}
        </span>
      ) : null}
    </button>
  );
});

function PresenceStack({ members }: { members: PresenceMember[] }) {
  if (!members.length) return null;
  const unique = [...new Map(members.map((m) => [m.userId, m])).values()];
  return (
    <div className="flex items-center" data-testid="inventory-presence" aria-label={`${unique.length} other ${unique.length === 1 ? 'person' : 'people'} viewing`}>
      {unique.slice(0, 4).map((m) => (
        <Tooltip key={m.userId}>
          <TooltipTrigger asChild>
            <Avatar className="-ml-1.5 size-7 ring-2 ring-surface first:ml-0">
              {m.avatarUrl ? <AvatarImage src={m.avatarUrl} alt="" /> : null}
              <AvatarFallback className="text-[10px]">{initials(m.name)}</AvatarFallback>
            </Avatar>
          </TooltipTrigger>
          <TooltipContent>{m.name} is viewing</TooltipContent>
        </Tooltip>
      ))}
      {unique.length > 4 ? <span className="ml-1 text-caption text-fg-muted">+{unique.length - 4}</span> : null}
    </div>
  );
}
