'use server';
// Report actions: preview and save custom reports, schedule reports to email and WhatsApp (mocks in dev).
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import type { Tx } from '@/db/client';
import { reports, reportSchedules } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { requireSession, type Session } from '@/lib/auth';
import { can, scopeFor } from '@/lib/rbac';
import { REPORT_BY_KEY } from './catalog';
import { customDefinitionSchema, ENTITY_BY_KEY } from './custom';
import { cadenceLabel, cadenceToCron, cronToCadence, nextRunAt, type Cadence } from './range';
import { dimensionValues, reportScope, runCustomTx, scopeSql } from './run';

const rangeInput = z.object({
  preset: z.string().max(20).nullable().default(null),
  from: z.string().max(10).nullable().default(null),
  to: z.string().max(10).nullable().default(null),
});

export const previewCustomReport = action(
  { module: 'reports', perm: 'view', input: z.object({ definition: z.unknown(), range: rangeInput }) },
  async ({ tx, session, input }) => {
    const parsed = customDefinitionSchema.safeParse(input.definition);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0]?.message ?? 'Check the report setup');
    const res = await runCustomTx(tx, session, parsed.data, 'Preview', input.range, new Date());
    if (!res) throw new ActionError('You cannot report on this');
    return res;
  },
);

export const saveCustomReport = action(
  {
    module: 'reports', perm: 'view',
    input: z.object({
      id: z.uuid().nullable().default(null),
      name: z.string().trim().min(2).max(80),
      description: z.string().trim().max(300).nullable().default(null),
      visibility: z.enum(['private', 'org']).default('private'),
      definition: z.unknown(),
    }),
    audit: { action: 'create', entityType: 'reports' }, tags: ['reports'],
  },
  async ({ tx, session, input, setAudit }) => {
    const parsed = customDefinitionSchema.safeParse(input.definition);
    if (!parsed.success) throw new ActionError(parsed.error.issues[0]?.message ?? 'Check the report setup');
    const e = ENTITY_BY_KEY.get(parsed.data.object)!;
    if (!reportScope(session, e.module, true)) throw new ActionError('You cannot report on this');
    if (input.visibility === 'org' && !can(session, 'reports', 'export')) throw new ActionError('Only people who can export reports can share them with everyone');
    // Stored in the builder's own shape and read back through customDefinitionSchema.
    const definition = parsed.data as unknown as typeof reports.$inferInsert.definition;
    if (input.id) {
      const [r] = await tx
        .update(reports)
        .set({ name: input.name, description: input.description, visibility: input.visibility, object: parsed.data.object, definition, updatedBy: session.userId, updatedAt: new Date() })
        .where(and(eq(reports.id, input.id), eq(reports.ownerUserId, session.userId), eq(reports.isSystem, false), isNull(reports.deletedAt)))
        .returning({ id: reports.id });
      if (!r) throw new ActionError('Only the person who made this report can change it');
      setAudit({ entityId: r.id, summary: `Updated report ${input.name}` });
      return { id: r.id };
    }
    const [r] = await tx
      .insert(reports)
      .values({ organisationId: session.orgId, name: input.name, description: input.description, object: parsed.data.object, definition, visibility: input.visibility, isSystem: false, ownerUserId: session.userId, createdBy: session.userId, updatedBy: session.userId })
      .returning({ id: reports.id });
    setAudit({ entityId: r!.id, summary: `Saved report ${input.name}` });
    return { id: r!.id };
  },
);

export const deleteSavedReport = action(
  { module: 'reports', perm: 'view', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'reports' }, tags: ['reports'] },
  async ({ tx, session, input, setAudit }) => {
    const [r] = await tx
      .update(reports)
      .set({ deletedAt: new Date(), updatedBy: session.userId })
      .where(and(eq(reports.id, input.id), eq(reports.ownerUserId, session.userId), eq(reports.isSystem, false), isNull(reports.deletedAt)))
      .returning({ id: reports.id, name: reports.name });
    if (!r) throw new ActionError('Only the person who made this report can delete it');
    await tx.update(reportSchedules).set({ isActive: false, deletedAt: new Date() }).where(eq(reportSchedules.reportId, r.id));
    setAudit({ entityId: r.id, summary: `Deleted report ${r.name}` });
    return { id: r.id };
  },
);

/** Distinct values for a builder filter. */
export async function fetchDimensionValues(object: string, dim: string): Promise<string[]> {
  const s = await requireSession();
  if (!can(s, 'reports', 'view') || typeof object !== 'string' || typeof dim !== 'string') return [];
  return dimensionValues(s, object.slice(0, 40), dim.slice(0, 40));
}

// ---------- schedules ----------

const scheduleInput = z
  .object({
    reportKey: z.string().max(60).nullable().default(null),
    reportId: z.uuid().nullable().default(null),
    frequency: z.enum(['daily', 'weekly', 'monthly']),
    hour: z.number().int().min(0).max(23),
    minute: z.number().int().min(0).max(59),
    weekday: z.number().int().min(0).max(6).optional(),
    monthDay: z.number().int().min(1).max(28).optional(),
    channels: z.array(z.enum(['email', 'whatsapp'])).min(1, 'Pick email, WhatsApp or both').max(2),
    recipientUserIds: z.array(z.uuid()).min(1, 'Pick at least one person').max(20),
  })
  .refine((v) => !!v.reportKey !== !!v.reportId, { message: 'Pick a report', path: ['reportKey'] });

export const createReportSchedule = action(
  { module: 'reports', perm: 'export', input: scheduleInput, audit: { action: 'create', entityType: 'report_schedules' }, tags: ['report-schedules'] },
  async ({ tx, session, input, setAudit }) => {
    let reportId = input.reportId;
    let name = '';
    if (input.reportKey) {
      const def = REPORT_BY_KEY.get(input.reportKey);
      if (!def || !reportScope(session, def.module, !!def.owner)) throw new ActionError('Unknown report');
      await tx.execute(sql`
        insert into reports (organisation_id, key, name, description, object, definition, is_system, visibility, created_by)
        values (${session.orgId}, ${def.key}, ${def.name}, ${def.description}, ${def.category.toLowerCase()}, ${JSON.stringify({ fields: def.columns.map((c) => c.key), filters: {} })}::jsonb, true, 'org', ${session.userId})
        on conflict (organisation_id, key) do nothing`);
      const [r] = await tx.select({ id: reports.id }).from(reports).where(and(eq(reports.key, def.key), isNull(reports.deletedAt))).limit(1);
      if (!r) throw new ActionError('Could not prepare the report');
      reportId = r.id;
      name = def.name;
    } else {
      const [r] = await tx
        .select({ id: reports.id, name: reports.name, owner: reports.ownerUserId, visibility: reports.visibility })
        .from(reports)
        .where(and(eq(reports.id, input.reportId!), isNull(reports.deletedAt)))
        .limit(1);
      if (!r || (r.owner !== session.userId && r.visibility !== 'org')) throw new ActionError('Unknown report');
      name = r.name;
    }
    // Recipients must be active people inside the sender's own report scope.
    const scope = scopeFor(session, 'reports', 'view') ?? 'own';
    const ids = sql.join(input.recipientUserIds.map((id) => sql`${id}::uuid`), sql`, `);
    const ok = (await tx.execute(sql`select u.id from users u where u.id in (${ids}) and u.deleted_at is null and u.is_active and ${scopeSql(session, scope, 'u.id')}`)) as unknown as { id: string }[];
    if (ok.length !== new Set(input.recipientUserIds).size) throw new ActionError('You can only send reports to people you manage');
    const cadence: Cadence = { frequency: input.frequency, hour: input.hour, minute: input.minute, weekday: input.weekday, monthDay: input.monthDay };
    const [s] = await tx
      .insert(reportSchedules)
      .values({
        organisationId: session.orgId, reportId: reportId!, cron: cadenceToCron(cadence), timezone: 'Asia/Kolkata', channels: input.channels,
        recipientUserIds: [...new Set(input.recipientUserIds)], format: 'html', isActive: true, nextRunAt: nextRunAt(cadence, new Date()), createdBy: session.userId, updatedBy: session.userId,
      })
      .returning({ id: reportSchedules.id, nextRunAt: reportSchedules.nextRunAt });
    setAudit({ entityId: s!.id, summary: `Scheduled ${name}: ${cadenceLabel(cadence)}` });
    return { id: s!.id, nextRunAt: s!.nextRunAt };
  },
);

async function ownSchedule(tx: Tx, session: Session, id: string) {
  const [s] = await tx.select({ id: reportSchedules.id, createdBy: reportSchedules.createdBy, cron: reportSchedules.cron }).from(reportSchedules).where(and(eq(reportSchedules.id, id), isNull(reportSchedules.deletedAt))).limit(1);
  if (!s) throw new ActionError('Schedule not found');
  if (s.createdBy !== session.userId && scopeFor(session, 'reports', 'view') !== 'all') throw new ActionError('Only the person who set this up can change it');
  return s;
}

export const setReportScheduleActive = action(
  { module: 'reports', perm: 'export', input: z.object({ id: z.uuid(), active: z.boolean() }), audit: { action: 'update', entityType: 'report_schedules' }, tags: ['report-schedules'] },
  async ({ tx, session, input, setAudit }) => {
    const s = await ownSchedule(tx, session, input.id);
    const cadence = cronToCadence(s.cron) ?? { frequency: 'daily' as const, hour: 8, minute: 0 };
    await tx
      .update(reportSchedules)
      .set({ isActive: input.active, nextRunAt: input.active ? nextRunAt(cadence, new Date()) : null, updatedBy: session.userId, updatedAt: new Date() })
      .where(eq(reportSchedules.id, s.id));
    setAudit({ entityId: s.id, summary: input.active ? 'Resumed a report schedule' : 'Paused a report schedule' });
    return { id: s.id };
  },
);

export const deleteReportSchedule = action(
  { module: 'reports', perm: 'export', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'report_schedules' }, tags: ['report-schedules'] },
  async ({ tx, session, input, setAudit }) => {
    const s = await ownSchedule(tx, session, input.id);
    await tx.update(reportSchedules).set({ deletedAt: new Date(), isActive: false, updatedBy: session.userId }).where(eq(reportSchedules.id, s.id));
    setAudit({ entityId: s.id, summary: 'Deleted a report schedule' });
    return { id: s.id };
  },
);

/** Sends a schedule now (outside its timetable), through the same path as the worker. */
const sendReportScheduleNow = action(
  { module: 'reports', perm: 'export', input: z.object({ id: z.uuid() }) },
  async ({ tx, session, input }) => {
    const s = await ownSchedule(tx, session, input.id);
    return { id: s.id };
  },
);

export async function sendScheduleNow(id: string): Promise<{ ok: true; sent: number; skipped: number } | { ok: false; error: string }> {
  const check = await sendReportScheduleNow({ id });
  if (!check.ok) return check;
  const session = await requireSession();
  const { runSchedule } = await import('./jobs');
  const res = await runSchedule(session.orgId, id, new Date());
  if (!res) return { ok: false, error: 'Schedule not found' };
  return { ok: true, sent: res.sent.length, skipped: res.skipped.length };
}
