'use client';
import {
  BarChart3, Bell, BookOpen, Briefcase, Building, Building2, Calendar, CalendarCheck, CheckSquare, ClipboardList,
  Coins, CreditCard, DoorOpen, FileInput, FileText, FlaskConical, FolderKanban, Gauge, Handshake, Home, Image,
  Inbox, KeyRound, Landmark, LayoutGrid, LifeBuoy, Link2, LineChart, Map, Megaphone, Menu, MessageSquareQuote,
  PhoneCall, PiggyBank, Plug, Receipt, ScrollText, Send, Settings, Shuffle, Sparkles, Star, Target, Users,
  UserRound, Wallet, Workflow, Wrench, type LucideIcon,
} from 'lucide-react';
import type { IconName } from './nav-config';

export const NAV_ICONS: Record<IconName, LucideIcon> = {
  home: Home, inbox: Inbox, tasks: CheckSquare, calendar: Calendar, leads: Target, pipeline: FolderKanban,
  calling: PhoneCall, visits: CalendarCheck, walkins: DoorOpen, deals: Handshake, contacts: Users,
  listings: LayoutGrid, buildings: Building2, owners: UserRound, projects: Building, matches: Sparkles,
  leases: ScrollText, deposits: PiggyBank, keys: KeyRound, maintenance: Wrench, bookings: ClipboardList,
  payments: CreditCard, commissions: Coins, invoices: Receipt, expenses: Wallet, campaigns: Megaphone,
  automations: Workflow, broadcasts: Send, segments: Shuffle, templates: FileText, ads: LineChart,
  reviews: Star, pages: FileText, posts: BookOpen, areas: Map, media: Image, forms: FileInput, menus: Menu,
  redirects: Link2, site: Landmark, cobrokers: Handshake, channel: Briefcase, dashboards: Gauge,
  reports: BarChart3, insights: MessageSquareQuote, settings: Settings, integrations: Plug,
  playground: FlaskConical, help: LifeBuoy,
};

export { Bell };
