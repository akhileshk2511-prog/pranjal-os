'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { LogOut, Monitor, Smartphone } from 'lucide-react';
import { toast } from 'sonner';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import {
  revokeMyOtherSessions,
  revokeMySession,
  revokeUserSession,
  type SessionView,
  type UserSessionsView,
} from '@/modules/admin/sessions';

const fmt = new Intl.DateTimeFormat('en-IN', { day: 'numeric', month: 'short', year: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: 'Asia/Kolkata' });

function DeviceIcon({ ua }: { ua: string | null }) {
  const mobile = ua ? /mobile|android|iphone|ipad/i.test(ua) : false;
  const Icon = mobile ? Smartphone : Monitor;
  return <Icon className="size-5 shrink-0 text-fg-muted" aria-hidden />;
}

function SessionLine({ s, action }: { s: SessionView; action?: React.ReactNode }) {
  return (
    <li className="flex items-center gap-3 px-4 py-3" data-testid="session-row">
      <DeviceIcon ua={s.userAgent} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2 text-ui font-medium text-fg">
          {s.device ?? 'Unknown device'}
          {s.current ? <Badge variant="success">This device</Badge> : null}
        </div>
        <p className="text-small text-fg-muted">
          {s.ip ?? 'Unknown IP'} · last active {fmt.format(new Date(s.lastActiveAt))} · signed in {fmt.format(new Date(s.createdAt))}
        </p>
      </div>
      {action}
    </li>
  );
}

export function MySessions({ sessions }: { sessions: SessionView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const others = sessions.filter((s) => !s.current).length;

  function revoke(id: string) {
    start(async () => {
      const res = await revokeMySession({ sessionId: id });
      if (!res.ok) return void toast.error(res.error);
      toast.success('Device signed out');
      router.refresh();
    });
  }
  function revokeOthers() {
    start(async () => {
      const res = await revokeMyOtherSessions();
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Signed out ${res.data.count} other device${res.data.count === 1 ? '' : 's'}`);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="my-sessions-h">
      <div className="mb-3 flex items-center justify-between gap-3">
        <h2 id="my-sessions-h" className="font-display text-h3 font-semibold text-fg">Your sessions</h2>
        {others > 0 ? (
          <Button variant="secondary" size="sm" onClick={revokeOthers} disabled={pending}>
            <LogOut aria-hidden /> Sign out all other devices
          </Button>
        ) : null}
      </div>
      <ul className="divide-y divide-border rounded-md border border-border bg-surface">
        {sessions.map((s) => (
          <SessionLine
            key={s.id}
            s={s}
            action={
              s.current ? null : (
                <Button variant="ghost" size="sm" onClick={() => revoke(s.id)} disabled={pending}>
                  Sign out
                </Button>
              )
            }
          />
        ))}
      </ul>
    </section>
  );
}

export function TeamSessions({ users }: { users: UserSessionsView[] }) {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [onlyActive, setOnlyActive] = useState(true);
  const shown = onlyActive ? users.filter((u) => u.sessions.length > 0) : users;

  function revoke(id: string, name: string) {
    start(async () => {
      const res = await revokeUserSession({ sessionId: id });
      if (!res.ok) return void toast.error(res.error);
      toast.success(`Signed out ${name} on that device`);
      router.refresh();
    });
  }

  return (
    <section aria-labelledby="team-sessions-h">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 id="team-sessions-h" className="font-display text-h3 font-semibold text-fg">Everyone&apos;s sessions</h2>
          <p className="text-small text-fg-muted">Sign out a lost phone or a person who has left. They are signed out on their next click.</p>
        </div>
        <label className="flex items-center gap-2 text-small text-fg-muted">
          <input type="checkbox" checked={onlyActive} onChange={(e) => setOnlyActive(e.target.checked)} className="size-4" />
          Only people signed in
        </label>
      </div>
      <div className="space-y-4">
        {shown.map((u) => (
          <div key={u.userId} className="rounded-md border border-border bg-surface" data-testid="user-sessions">
            <div className="flex items-center gap-2 border-b border-border px-4 py-2">
              <span className="font-medium text-fg">{u.fullName}</span>
              <span className="text-small text-fg-muted">{u.email}</span>
              {u.roleName ? <Badge className="ml-auto">{u.roleName}</Badge> : null}
            </div>
            {u.sessions.length === 0 ? (
              <p className="px-4 py-3 text-small text-fg-muted">Not signed in anywhere.</p>
            ) : (
              <ul className="divide-y divide-border">
                {u.sessions.map((s) => (
                  <SessionLine
                    key={s.id}
                    s={s}
                    action={
                      s.current ? null : (
                        <Button variant="ghost" size="sm" onClick={() => revoke(s.id, u.fullName)} disabled={pending} aria-label={`Sign out ${u.fullName} on ${s.device ?? 'this device'}`}>
                          Sign out
                        </Button>
                      )
                    }
                  />
                ))}
              </ul>
            )}
          </div>
        ))}
      </div>
    </section>
  );
}
