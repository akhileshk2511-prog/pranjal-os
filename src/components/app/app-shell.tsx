'use client';
import * as React from 'react';
import Link from 'next/link';
import { usePathname, useRouter } from 'next/navigation';
import { useTheme } from 'next-themes';
import {
  Activity, Bell, ChevronsLeft, ChevronsRight, LogOut, Menu as MenuIcon, Moon, Plus, Search, Sun, UserRound, Zap,
} from 'lucide-react';
import { Logo } from '@/components/brand/logo';
import { Avatar, AvatarFallback, AvatarImage, initials } from '@/components/ui/avatar';
import { Button } from '@/components/ui/button';
import {
  DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator,
  DropdownMenuShortcut, DropdownMenuTrigger,
} from '@/components/ui/dropdown-menu';
import { Kbd } from '@/components/ui/kbd';
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover';
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from '@/components/ui/select';
import { Sheet, SheetContent, SheetTitle } from '@/components/ui/sheet';
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip';
import { CREATE_KEYS, PALETTE_ACTIONS } from '@/lib/shortcuts/registry';
import { useGlobalShortcuts } from '@/lib/shortcuts/use-global-shortcuts';
import { cn } from '@/lib/utils';
import { signOutAction } from '@/app/(app)/app/actions';
import { PerfPanel } from '@/components/dev/perf-panel';
import { setMyAvailability } from '@/modules/admin/profile-actions';
import { toast } from 'sonner';
import { RealtimeToasts } from './realtime-toasts';
import { CommandPalette } from './command-palette';
import { GO_KEYS, type NavGroup, type NavItem } from './nav-config';
import { NAV_ICONS } from './nav-icons';
import { ShortcutSheet } from './shortcut-sheet';
import type { ShellData } from './types';

const SIDEBAR_COOKIE = 'pos_sidebar';

function isActive(pathname: string, href: string): boolean {
  if (href === '/app') return pathname === '/app';
  return pathname === href || pathname.startsWith(`${href}/`);
}

function NavLink({ item, collapsed, pathname, onNavigate }: { item: NavItem; collapsed: boolean; pathname: string; onNavigate?: () => void }) {
  const Icon = NAV_ICONS[item.icon];
  const active = isActive(pathname, item.href);
  const link = (
    <Link
      href={item.href}
      prefetch
      onClick={onNavigate}
      aria-current={active ? 'page' : undefined}
      className={cn(
        'group flex h-8 items-center gap-2.5 rounded-sm px-2 text-ui text-fg-muted transition-colors duration-(--duration-micro) hover:bg-neutral-100 hover:text-fg focus-visible:outline-2 focus-visible:outline-ring dark:hover:bg-surface-raised max-md:h-11',
        active && 'bg-brand-50 font-medium text-brand-700 hover:bg-brand-50 hover:text-brand-700 dark:bg-surface-raised dark:text-fg',
        collapsed && 'justify-center px-0',
      )}
    >
      <Icon className={cn('size-4 shrink-0', active ? 'text-primary' : 'text-fg-muted group-hover:text-fg')} aria-hidden />
      {collapsed ? <span className="sr-only">{item.label}</span> : <span className="truncate">{item.label}</span>}
    </Link>
  );
  if (!collapsed) return link;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{link}</TooltipTrigger>
      <TooltipContent side="right">{item.label}</TooltipContent>
    </Tooltip>
  );
}

function NavTree({ nav, collapsed, pathname, onNavigate }: { nav: NavGroup[]; collapsed: boolean; pathname: string; onNavigate?: () => void }) {
  const main = nav.filter((g) => !g.bottom);
  const bottom = nav.filter((g) => g.bottom);
  const renderGroup = (g: NavGroup) => (
    <div key={g.id} role="group" aria-labelledby={`nav-${g.id}`} className="flex flex-col gap-0.5">
      <div
        id={`nav-${g.id}`}
        className={cn('px-2 pt-4 pb-1 text-caption font-semibold uppercase tracking-wide text-fg-muted', collapsed && 'sr-only')}
      >
        {g.label}
      </div>
      {g.items.map((item) => (
        <NavLink key={item.href} item={item} collapsed={collapsed} pathname={pathname} onNavigate={onNavigate} />
      ))}
    </div>
  );
  return (
    <>
      <div className="flex-1 overflow-y-auto px-2 pb-4">{main.map(renderGroup)}</div>
      {bottom.length > 0 && <div className="border-t border-border px-2 pb-3">{bottom.map(renderGroup)}</div>}
    </>
  );
}

type Availability = ShellData['user']['availability'];
const AVAILABILITY_LABEL: Record<Availability, string> = { available: 'Available', away: 'Away', on_leave: 'On leave', offline: 'Offline' };

function AvailabilityToggle({ collapsed, initial }: { collapsed: boolean; initial: Availability }) {
  const [value, setValue] = React.useState<Availability>(initial);
  const [, startTransition] = React.useTransition();
  if (collapsed) return null;
  const dot = value === 'available' ? 'bg-success' : value === 'away' ? 'bg-warning' : 'bg-neutral-400';
  const onChange = (next: string) => {
    const prev = value;
    const v = next as Availability;
    setValue(v); // optimistic; routing reads this from the server
    startTransition(async () => {
      const res = await setMyAvailability({ availability: v });
      if (!res.ok) {
        setValue(prev);
        toast.error('Could not update your availability', { description: res.error });
      }
    });
  };
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label="Your availability" className="h-8">
        <span className="flex items-center gap-2">
          <span className={cn('size-2 rounded-full', dot)} aria-hidden />
          <SelectValue>{AVAILABILITY_LABEL[value]}</SelectValue>
        </span>
      </SelectTrigger>
      <SelectContent>
        <SelectItem value="available">Available</SelectItem>
        <SelectItem value="away">Away</SelectItem>
        <SelectItem value="on_leave">On leave</SelectItem>
      </SelectContent>
    </Select>
  );
}

async function pingWorker() {
  const res = await fetch('/api/dev/ping', { method: 'POST' });
  if (!res.ok) toast.error('Worker ping failed', { description: 'Is the worker running? Start it with pnpm dev or pnpm worker.' });
  else toast('Ping sent to the background worker', { description: 'A reply toast should arrive within 2 seconds.' });
}

function UserMenu({ data }: { data: ShellData }) {
  const { user } = data;
  const { resolvedTheme, setTheme } = useTheme();
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="ghost" size="icon" aria-label={`Account menu for ${user.fullName}`} className="rounded-full">
          <Avatar className="size-8">
            {user.avatarUrl ? <AvatarImage src={user.avatarUrl} alt="" /> : null}
            <AvatarFallback>{initials(user.fullName)}</AvatarFallback>
          </Avatar>
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-60">
        <DropdownMenuLabel className="normal-case tracking-normal">
          <span className="block text-ui font-semibold text-fg">{user.fullName}</span>
          <span className="block text-caption font-normal text-fg-muted">{user.roleName}, {user.orgName}</span>
        </DropdownMenuLabel>
        <DropdownMenuSeparator />
        <DropdownMenuItem asChild>
          <Link href="/app/settings/profile">
            <UserRound /> Profile and sessions
          </Link>
        </DropdownMenuItem>
        <DropdownMenuItem className="sm:hidden" onSelect={() => setTheme(resolvedTheme === 'dark' ? 'light' : 'dark')}>
          <Moon /> {resolvedTheme === 'dark' ? 'Light mode' : 'Dark mode'}
        </DropdownMenuItem>
        {process.env.NODE_ENV !== 'production' ? (
          <DropdownMenuItem onSelect={() => void pingWorker()}>
            <Activity /> Test background worker
          </DropdownMenuItem>
        ) : null}
        <DropdownMenuSeparator />
        <form action={signOutAction}>
          <DropdownMenuItem asChild>
            <button type="submit" className="w-full">
              <LogOut /> Sign out
            </button>
          </DropdownMenuItem>
        </form>
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

function ThemeToggle() {
  const { resolvedTheme, setTheme } = useTheme();
  const dark = resolvedTheme === 'dark';
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={dark ? 'Switch to light mode' : 'Switch to dark mode'}
      onClick={() => setTheme(dark ? 'light' : 'dark')}
    >
      <Sun className="hidden dark:block" aria-hidden />
      <Moon className="dark:hidden" aria-hidden />
    </Button>
  );
}

function Notifications() {
  return (
    <Popover>
      <PopoverTrigger asChild>
        <Button variant="ghost" size="icon" aria-label="Notifications">
          <Bell aria-hidden />
        </Button>
      </PopoverTrigger>
      <PopoverContent align="end" className="w-80 p-0">
        <div className="border-b border-border px-4 py-3 font-display text-h4 font-semibold">Notifications</div>
        <p className="px-4 py-8 text-center text-ui text-fg-muted">
          You are all caught up. New leads, assignments and reminders will show here.
        </p>
      </PopoverContent>
    </Popover>
  );
}

function QuickAdd({ actionIds }: { actionIds: string[] }) {
  const items = PALETTE_ACTIONS.filter((a) => actionIds.includes(a.id) && a.id !== 'shortcuts' && a.keys);
  if (items.length === 0) return null;
  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button size="icon" aria-label="Quick add">
          <Plus aria-hidden />
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end">
        <DropdownMenuLabel>Create</DropdownMenuLabel>
        {items.map((a) => (
          <DropdownMenuItem key={a.id} asChild>
            <Link href={a.href}>
              <Zap /> {a.label}
              <DropdownMenuShortcut>{a.keys?.join(' ')}</DropdownMenuShortcut>
            </Link>
          </DropdownMenuItem>
        ))}
      </DropdownMenuContent>
    </DropdownMenu>
  );
}

const MOBILE_TABS = ['/app', '/app/leads', '/app/calling', '/app/listings'];
const MOBILE_LABELS: Record<string, string> = { '/app/calling': 'Calling' };

export function AppShell({ data, children }: { data: ShellData; children: React.ReactNode }) {
  const pathname = usePathname();
  const router = useRouter();
  const [collapsed, setCollapsed] = React.useState(data.sidebarCollapsed);
  const [paletteOpen, setPaletteOpen] = React.useState(false);
  const [sheetOpen, setSheetOpen] = React.useState(false);
  const [mobileOpen, setMobileOpen] = React.useState(false);

  const toggleSidebar = React.useCallback(() => {
    setCollapsed((c) => {
      const next = !c;
      document.cookie = `${SIDEBAR_COOKIE}=${next ? '1' : '0'}; path=/; max-age=31536000; samesite=lax`;
      return next;
    });
  }, []);

  const allowedHrefs = React.useMemo(() => new Set(data.nav.flatMap((g) => g.items.map((i) => i.href))), [data.nav]);

  useGlobalShortcuts({
    openPalette: () => setPaletteOpen(true),
    openShortcutSheet: () => setSheetOpen(true),
    toggleSidebar,
    go: (key) => {
      const target = GO_KEYS[key];
      if (!target || !allowedHrefs.has(target.href)) return false;
      router.push(target.href);
      return true;
    },
    create: (key) => {
      const id = CREATE_KEYS[key];
      const action = PALETTE_ACTIONS.find((a) => a.id === id);
      if (!action || !data.actionIds.includes(action.id)) return false;
      router.push(action.href);
      return true;
    },
  });

  const mobileTabs = data.nav.flatMap((g) => g.items).filter((i) => MOBILE_TABS.includes(i.href));

  return (
    <div className="flex min-h-dvh bg-bg">
      <a
        href="#main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-2 focus:left-2 focus:z-[60] focus:rounded-sm focus:bg-surface focus:px-3 focus:py-2 focus:shadow-md"
      >
        Skip to content
      </a>

      {/* Desktop sidebar */}
      <aside
        aria-label="Main navigation"
        className={cn(
          'sticky top-0 hidden h-dvh shrink-0 flex-col border-r border-border bg-surface md:flex',
          collapsed ? 'w-16' : 'w-60',
        )}
      >
        <div className={cn('flex h-14 items-center border-b border-border px-3', collapsed ? 'justify-center' : 'justify-between')}>
          <Link href="/app" aria-label="Pranjal OS home" className="rounded-sm focus-visible:outline-2 focus-visible:outline-ring">
            {collapsed ? <Logo variant="icon" height={28} /> : (
              <span className="inline-flex rounded-sm dark:bg-white dark:px-1.5 dark:py-1">
                <Logo height={30} priority />
              </span>
            )}
          </Link>
        </div>
        <nav aria-label="Primary" className="flex min-h-0 flex-1 flex-col">
          <NavTree nav={data.nav} collapsed={collapsed} pathname={pathname} />
        </nav>
        <div className={cn('flex flex-col gap-2 border-t border-border p-2', collapsed && 'items-center')}>
          <AvailabilityToggle collapsed={collapsed} initial={data.user.availability} />
          <Tooltip>
            <TooltipTrigger asChild>
              <Button
                variant="ghost"
                size="sm"
                onClick={toggleSidebar}
                aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
                className={cn('justify-start text-fg-muted', collapsed && 'justify-center')}
              >
                {collapsed ? <ChevronsRight aria-hidden /> : <ChevronsLeft aria-hidden />}
                {!collapsed && <span>Collapse</span>}
              </Button>
            </TooltipTrigger>
            <TooltipContent side="right">
              Toggle sidebar <Kbd className="border-neutral-700 bg-neutral-800 text-neutral-200">Ctrl B</Kbd>
            </TooltipContent>
          </Tooltip>
        </div>
      </aside>

      <div className="flex min-w-0 flex-1 flex-col">
        <header className="sticky top-0 z-40 flex h-14 items-center gap-2 border-b border-border bg-surface/95 px-3 backdrop-blur md:px-4">
          <Button variant="ghost" size="icon" className="md:hidden" aria-label="Open navigation" onClick={() => setMobileOpen(true)}>
            <MenuIcon aria-hidden />
          </Button>
          <Link href="/app" className="md:hidden" aria-label="Pranjal OS home">
            <Logo variant="icon" height={28} />
          </Link>
          <button
            type="button"
            onClick={() => setPaletteOpen(true)}
            className="flex h-9 min-w-0 items-center gap-2 rounded-sm border border-border bg-bg px-3 text-left text-ui text-fg-muted transition-colors hover:border-neutral-300 focus-visible:outline-2 focus-visible:outline-ring sm:flex-1 md:max-w-md max-md:h-11 max-sm:size-11 max-sm:shrink-0 max-sm:justify-center max-sm:px-0"
            aria-label="Search leads, listings, people or actions"
          >
            <Search className="size-4 shrink-0" aria-hidden />
            <span className="truncate max-sm:sr-only">Search or jump to</span>
            <span className="ml-auto hidden gap-1 sm:flex">
              <Kbd>Ctrl</Kbd>
              <Kbd>K</Kbd>
            </span>
          </button>
          <div className="ml-auto flex items-center gap-1">
            <QuickAdd actionIds={data.actionIds} />
            <Notifications />
            <span className="max-sm:hidden"><ThemeToggle /></span>
            <UserMenu data={data} />
          </div>
        </header>

        <main id="main" tabIndex={-1} className="min-w-0 flex-1 pb-20 outline-none md:pb-0">
          {children}
        </main>
        {process.env.NODE_ENV !== 'production' ? <PerfPanel /> : null}
        <RealtimeToasts userId={data.user.id} />
      </div>

      {/* Mobile bottom nav */}
      <nav
        aria-label="Quick navigation"
        className="fixed inset-x-0 bottom-0 z-40 flex border-t border-border bg-surface pb-[env(safe-area-inset-bottom)] md:hidden"
      >
        {mobileTabs.map((item) => {
          const Icon = NAV_ICONS[item.icon];
          const active = isActive(pathname, item.href);
          return (
            <Link
              key={item.href}
              href={item.href}
              aria-current={active ? 'page' : undefined}
              className={cn('flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-caption', active ? 'text-primary' : 'text-fg-muted')}
            >
              <Icon className="size-5" aria-hidden />
              <span className="whitespace-nowrap">{MOBILE_LABELS[item.href] ?? item.label}</span>
            </Link>
          );
        })}
        <button
          type="button"
          onClick={() => setMobileOpen(true)}
          className="flex min-h-14 flex-1 flex-col items-center justify-center gap-0.5 text-caption text-fg-muted"
        >
          <MenuIcon className="size-5" aria-hidden />
          More
        </button>
      </nav>

      <Sheet open={mobileOpen} onOpenChange={setMobileOpen}>
        <SheetContent side="left" className="w-72 gap-0 p-0">
          <SheetTitle className="flex h-14 items-center border-b border-border px-4">
            <Logo height={24} />
          </SheetTitle>
          <nav aria-label="All sections" className="flex min-h-0 flex-1 flex-col">
            <NavTree nav={data.nav} collapsed={false} pathname={pathname} onNavigate={() => setMobileOpen(false)} />
          </nav>
        </SheetContent>
      </Sheet>

      <CommandPalette open={paletteOpen} onOpenChange={setPaletteOpen} nav={data.nav} actionIds={data.actionIds} />
      <ShortcutSheet open={sheetOpen} onOpenChange={setSheetOpen} />
    </div>
  );
}
