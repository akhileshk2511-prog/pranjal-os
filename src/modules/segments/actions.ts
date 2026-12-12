'use server';
// Segment builder actions: live preview while editing, save (recomputes members), refresh and delete.
import { and, eq, isNull, sql } from 'drizzle-orm';
import { z } from 'zod';
import { segments, workflows } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { cleanDefinition, definitionSchema } from './definition';
import { countSegment, recomputeSegment, sampleSegment } from './service';

export const previewSegment = action({ module: 'segments', perm: 'view', input: z.object({ definition: definitionSchema }) }, async ({ tx, input }) => {
  const def = cleanDefinition(input.definition);
  const [count, sample] = await Promise.all([countSegment(tx, def), sampleSegment(tx, def)]);
  return { ...count, sample };
});

const saveInput = z.object({
  id: z.uuid().optional(),
  name: z.string().trim().min(3, 'Give it a name of at least 3 letters').max(80),
  definition: definitionSchema,
});

export const saveSegment = action(
  { module: 'segments', perm: 'create', input: saveInput, audit: { action: 'update', entityType: 'segments' }, tags: ['segments'] },
  async ({ tx, session, input, setAudit }) => {
    const def = cleanDefinition(input.definition);
    const [dupe] = await tx
      .select({ id: segments.id })
      .from(segments)
      .where(and(isNull(segments.deletedAt), sql`lower(${segments.name}) = lower(${input.name})`, input.id ? sql`${segments.id} <> ${input.id}` : sql`true`))
      .limit(1);
    if (dupe) throw new ActionError('A segment with this name already exists', { name: ['Pick another name'] });
    let id = input.id;
    if (id) {
      const [u] = await tx.update(segments).set({ name: input.name, definition: def, updatedBy: session.userId, updatedAt: new Date() }).where(and(eq(segments.id, id), isNull(segments.deletedAt))).returning({ id: segments.id });
      if (!u) throw new ActionError('Segment not found');
    } else {
      const [c] = await tx.insert(segments).values({ organisationId: session.orgId, createdBy: session.userId, name: input.name, entity: 'leads', definition: def, isDynamic: true }).returning({ id: segments.id });
      id = c!.id;
    }
    const members = await recomputeSegment(tx, id);
    setAudit({ entityId: id, summary: `Segment ${input.name}: ${members} contacts` });
    return { id, members };
  },
);

export const refreshSegment = action({ module: 'segments', perm: 'view', input: z.object({ id: z.uuid() }), tags: ['segments'] }, async ({ tx, input }) => {
  return { members: await recomputeSegment(tx, input.id) };
});

export const deleteSegment = action(
  { module: 'segments', perm: 'delete', input: z.object({ id: z.uuid() }), audit: { action: 'delete', entityType: 'segments' }, tags: ['segments'] },
  async ({ tx, input }) => {
    const [used] = await tx.select({ name: workflows.name }).from(workflows).where(and(isNull(workflows.deletedAt), sql`${workflows.triggerConfig}->>'segmentId' = ${input.id}`)).limit(1);
    if (used) throw new ActionError(`The automation "${used.name}" uses this segment. Change it first.`);
    const [d] = await tx.update(segments).set({ deletedAt: new Date() }).where(and(eq(segments.id, input.id), isNull(segments.deletedAt))).returning({ id: segments.id });
    if (!d) throw new ActionError('Segment not found');
    return d;
  },
);
