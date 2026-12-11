// Reports, schedules, dashboards, widgets, targets, gamification, market statistics.
import { boolean, date, index, integer, jsonb, numeric, pgTable, text, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { tenantColumns, tstz } from './_columns';
import { teams, users } from './core';
import { targetMetric, targetPeriod, visibility } from './enums';
import { buildings, microMarkets } from './properties';

export const reports = pgTable(
  'reports',
  {
    ...tenantColumns(),
    key: text(), // set for the 30+ prebuilt reports
    name: text().notNull(),
    description: text(),
    object: text().notNull(), // leads, calls, visits, listings, deals, leases, commissions ...
    definition: jsonb()
      .$type<{ fields: string[]; filters: Record<string, unknown>; groupBy?: string[]; measures?: { field: string; agg: string }[]; chart?: string; dateRange?: string }>()
      .notNull(),
    isSystem: boolean().notNull().default(false),
    visibility: visibility().notNull().default('private'),
    ownerUserId: uuid().references(() => users.id),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key), index().on(t.organisationId, t.ownerUserId)],
);

export const reportSchedules = pgTable(
  'report_schedules',
  {
    ...tenantColumns(),
    reportId: uuid().notNull().references(() => reports.id, { onDelete: 'cascade' }),
    cron: text().notNull(),
    timezone: text().notNull().default('Asia/Kolkata'),
    channels: text().array().notNull(), // email, whatsapp
    recipientUserIds: uuid().array().notNull(),
    format: text().notNull().default('pdf'),
    isActive: boolean().notNull().default(true),
    lastRunAt: tstz(),
    nextRunAt: tstz(),
  },
  (t) => [index().on(t.isActive, t.nextRunAt)],
);

export const dashboards = pgTable(
  'dashboards',
  {
    ...tenantColumns(),
    name: text().notNull(),
    roleKey: text(), // default dashboard for a role
    ownerUserId: uuid().references(() => users.id),
    isDefault: boolean().notNull().default(false),
    layout: jsonb().$type<{ widgetId: string; x: number; y: number; w: number; h: number }[]>().notNull().default([]),
  },
  (t) => [index().on(t.organisationId, t.roleKey), index().on(t.organisationId, t.ownerUserId)],
);

export const widgets = pgTable(
  'widgets',
  {
    ...tenantColumns(),
    dashboardId: uuid().notNull().references(() => dashboards.id, { onDelete: 'cascade' }),
    type: text().notNull(), // kpi, chart, list, leaderboard, agenda, funnel
    title: text().notNull(),
    reportId: uuid().references(() => reports.id),
    config: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [index().on(t.organisationId, t.dashboardId)],
);

export const targets = pgTable(
  'targets',
  {
    ...tenantColumns(),
    userId: uuid().references(() => users.id),
    teamId: uuid().references(() => teams.id),
    metric: targetMetric().notNull(),
    period: targetPeriod().notNull(),
    periodStart: date().notNull(),
    value: numeric({ precision: 16, scale: 2, mode: 'number' }).notNull(), // paise for revenue
  },
  (t) => [uniqueIndex().on(t.organisationId, t.userId, t.teamId, t.metric, t.period, t.periodStart)],
);

export const achievements = pgTable(
  'achievements',
  {
    ...tenantColumns(),
    userId: uuid().notNull().references(() => users.id),
    badgeKey: text().notNull(), // first_call, streak_7, 100_dials_day, visit_master
    awardedAt: tstz().notNull().defaultNow(),
    meta: jsonb().$type<Record<string, unknown>>(),
  },
  (t) => [index().on(t.organisationId, t.userId)],
);

/** Monthly ₹/sq ft and rent statistics per micro-market or building, computed from closed deals and listings. */
export const marketStats = pgTable(
  'market_stats',
  {
    ...tenantColumns(),
    microMarketId: uuid().references(() => microMarkets.id),
    buildingId: uuid().references(() => buildings.id),
    month: date().notNull(),
    segment: text().notNull(), // residential | commercial
    bhk: numeric({ precision: 3, scale: 1, mode: 'number' }),
    metric: text().notNull(), // sale_psf_median, rent_median, rent_yield, days_on_market
    value: numeric({ precision: 16, scale: 2, mode: 'number' }).notNull(),
    sampleSize: integer().notNull(),
    isPublic: boolean().notNull().default(false),
  },
  (t) => [index().on(t.organisationId, t.microMarketId, t.metric, t.month), index().on(t.organisationId, t.buildingId, t.metric, t.month)],
);
