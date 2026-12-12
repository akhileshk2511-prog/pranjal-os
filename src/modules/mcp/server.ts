// MCP server for Pranjal OS: read tools (search, lead record, tasks, reports) and two safe write tools (create task,
// add note). Each call runs as the person who created the API key, so their role and record visibility apply, and
// the key's scopes must also allow it. Writes and record reads are audited against the key. Never returns phone
// numbers or email addresses.
import 'server-only';
import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { and, asc, desc, eq, inArray, isNull } from 'drizzle-orm';
import { z } from 'zod';
import { withOrg } from '@/db/client';
import { activities, contacts, leads, microMarkets, stages, tasks, users } from '@/db/schema';
import { writeAudit } from '@/lib/audit';
import type { Session } from '@/lib/auth/types';
import { can } from '@/lib/rbac';
import { runNlReport } from '@/modules/ai/nl-reports/service';
import { runNlSearch } from '@/modules/ai/nl-search/service';
import type { ApiPrincipal } from '@/modules/api-keys/auth';
import { hasScope, type ApiScope } from '@/modules/api-keys/service';
import { leadVisibleWhere } from '@/modules/leads/detail/access';
import { recordActivity } from '@/modules/timeline/write';

export const MCP_SERVER_NAME = 'pranjal-os';
export const MCP_SERVER_VERSION = '1.0.0';

export interface McpContext {
  principal: ApiPrincipal;
  session: Session;
  ip: string | null;
  userAgent: string | null;
}

type ToolResult = { content: { type: 'text'; text: string }[]; isError?: boolean; structuredContent?: Record<string, unknown> };

const ok = (data: Record<string, unknown>): ToolResult => ({ content: [{ type: 'text', text: JSON.stringify(data, null, 2) }], structuredContent: data });
const fail = (message: string): ToolResult => ({ content: [{ type: 'text', text: message }], isError: true });

/** Scope on the key plus permission on the person. Returns an error result, or null when allowed. */
export function guard(ctx: McpContext, scope: ApiScope, module: Parameters<typeof can>[1], perm: Parameters<typeof can>[2]): ToolResult | null {
  if (!hasScope(ctx.principal.scopes, scope)) return fail(`This API key lacks the ${scope} scope.`);
  if (!can(ctx.session, module, perm)) return fail(`${ctx.session.fullName}'s role cannot ${perm} ${module}.`);
  return null;
}

async function audit(ctx: McpContext, e: { action: 'create' | 'view_sensitive'; entityType: string; entityId: string | null; summary: string }) {
  await withOrg({ orgId: ctx.principal.orgId }, (tx) =>
    writeAudit(tx, { orgId: ctx.principal.orgId, actorType: 'api_key', actorId: ctx.principal.keyId, ...e, ip: ctx.ip, userAgent: ctx.userAgent, meta: { via: 'mcp', actingFor: ctx.session.userId } }),
  );
}

export function buildMcpServer(ctx: McpContext): McpServer {
  const server = new McpServer({ name: MCP_SERVER_NAME, version: MCP_SERVER_VERSION }, { capabilities: { tools: {} } });
  const s = ctx.session;

  server.registerTool(
    'search_listings',
    {
      title: 'Search listings',
      description: 'Find listings with a plain-language query, for example "2 bhk on rent in Lokhandwala under 80k". Returns up to 25 listings with price, area and code.',
      inputSchema: { query: z.string().min(2).max(300) },
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => {
      const denied = guard(ctx, 'listings:read', 'listings', 'view');
      if (denied) return denied;
      const r = await runNlSearch(s, query, { target: 'listings', limit: 25 });
      return ok({
        understood: r.query,
        listings: r.listings.map((l) => ({
          code: l.code, title: l.title, type: l.listingType, status: l.status, bhk: l.bhk, carpetSqft: l.carpetSqft, area: l.microMarketName, building: l.buildingName,
          priceRupees: l.pricePaise != null ? l.pricePaise / 100 : null, rentRupeesMonthly: l.rentPaiseMonthly != null ? l.rentPaiseMonthly / 100 : null, furnishing: l.furnishing,
        })),
      });
    },
  );

  server.registerTool(
    'search_leads',
    {
      title: 'Search leads',
      description: 'Find leads with a plain-language query, for example "hot rent leads in Andheri West with no activity for 7 days". Only leads the key owner can see. No phone numbers or emails.',
      inputSchema: { query: z.string().min(2).max(300) },
      annotations: { readOnlyHint: true },
    },
    async ({ query }) => {
      const denied = guard(ctx, 'leads:read', 'leads', 'view');
      if (denied) return denied;
      const r = await runNlSearch(s, query, { target: 'leads', limit: 25 });
      return ok({ understood: r.query, leads: r.leads.map((l) => ({ code: l.code, name: l.name, stage: l.stageName, status: l.status, temperature: l.temperature, intent: l.intent, budgetRupees: l.budgetPaise != null ? l.budgetPaise / 100 : null, monthly: l.monthly, owner: l.ownerName, lastActivityAt: l.lastActivityAt })) });
    },
  );

  server.registerTool(
    'get_lead',
    {
      title: 'Get a lead',
      description: 'A lead record by code (for example L-10421): requirement, stage, owner, open tasks and the last 10 timeline entries. No phone numbers or emails.',
      inputSchema: { code: z.string().regex(/^[A-Za-z]-?\d{3,8}$/, 'A lead code like L-10421') },
      annotations: { readOnlyHint: true },
    },
    async ({ code }) => {
      const denied = guard(ctx, 'leads:read', 'leads', 'view');
      if (denied) return denied;
      const out = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
        const [l] = await tx
          .select({
            id: leads.id, code: leads.code, name: contacts.fullName, stage: stages.name, status: leads.status, temperature: leads.temperature, intent: leads.intent,
            bhkMin: leads.bhkMin, bhkMax: leads.bhkMax, budget: leads.budgetMaxPaise, rent: leads.rentMaxPaise, areas: leads.microMarketIds, owner: users.fullName,
            score: leads.score, createdAt: leads.createdAt, lastActivityAt: leads.lastActivityAt,
          })
          .from(leads)
          .innerJoin(contacts, eq(contacts.id, leads.contactId))
          .leftJoin(stages, eq(stages.id, leads.stageId))
          .leftJoin(users, eq(users.id, leads.ownerUserId))
          .where(and(eq(leads.code, code.toUpperCase()), leadVisibleWhere(s)))
          .limit(1);
        if (!l) return null;
        const [areaRows, openTasks, timeline] = await Promise.all([
          l.areas?.length ? tx.select({ name: microMarkets.name }).from(microMarkets).where(inArray(microMarkets.id, l.areas)) : Promise.resolve([]),
          tx.select({ title: tasks.title, dueAt: tasks.dueAt, priority: tasks.priority }).from(tasks).where(and(eq(tasks.leadId, l.id), inArray(tasks.status, ['open', 'snoozed']), isNull(tasks.deletedAt))).orderBy(asc(tasks.dueAt)).limit(10),
          tx.select({ type: activities.type, title: activities.title, at: activities.occurredAt }).from(activities).where(eq(activities.leadId, l.id)).orderBy(desc(activities.occurredAt)).limit(10),
        ]);
        return {
          code: l.code, name: l.name, stage: l.stage, status: l.status, temperature: l.temperature, intent: l.intent, score: l.score,
          bhk: l.bhkMin ? (l.bhkMax && l.bhkMax !== l.bhkMin ? `${l.bhkMin} to ${l.bhkMax}` : String(l.bhkMin)) : null,
          budgetRupees: l.budget != null ? l.budget / 100 : null, rentRupeesMonthly: l.rent != null ? l.rent / 100 : null, areas: areaRows.map((a) => a.name),
          owner: l.owner, createdAt: l.createdAt.toISOString(), lastActivityAt: l.lastActivityAt?.toISOString() ?? null,
          openTasks: openTasks.map((t) => ({ title: t.title, dueAt: t.dueAt?.toISOString() ?? null, priority: t.priority })),
          timeline: timeline.map((t) => ({ type: t.type, title: t.title, at: t.at.toISOString() })),
          id: l.id,
        };
      });
      if (!out) return fail(`No lead ${code} that ${s.fullName} can see.`);
      await audit(ctx, { action: 'view_sensitive', entityType: 'leads', entityId: out.id, summary: `MCP read lead ${out.code}` });
      const { id: _id, ...rest } = out;
      void _id;
      return ok(rest);
    },
  );

  server.registerTool(
    'list_my_tasks',
    {
      title: 'My open tasks',
      description: 'Open tasks assigned to the API key owner, soonest first.',
      inputSchema: { limit: z.number().int().min(1).max(50).default(20) },
      annotations: { readOnlyHint: true },
    },
    async ({ limit }) => {
      const denied = guard(ctx, 'leads:read', 'tasks', 'view');
      if (denied) return denied;
      const rows = await withOrg({ orgId: s.orgId, userId: s.userId }, (tx) =>
        tx
          .select({ id: tasks.id, title: tasks.title, type: tasks.type, dueAt: tasks.dueAt, priority: tasks.priority, lead: leads.code })
          .from(tasks)
          .leftJoin(leads, eq(leads.id, tasks.leadId))
          .where(and(eq(tasks.assigneeId, s.userId), inArray(tasks.status, ['open', 'snoozed']), isNull(tasks.deletedAt)))
          .orderBy(asc(tasks.dueAt))
          .limit(limit),
      );
      return ok({ tasks: rows.map((t) => ({ ...t, dueAt: t.dueAt?.toISOString() ?? null })) });
    },
  );

  server.registerTool(
    'ask_report',
    {
      title: 'Ask for numbers',
      description: 'Answer a question about numbers with a report, for example "leads by source this month with conversion". Uses the key owner\'s report access.',
      inputSchema: { question: z.string().min(3).max(300) },
      annotations: { readOnlyHint: true },
    },
    async ({ question }) => {
      const denied = guard(ctx, 'leads:read', 'reports', 'view');
      if (denied) return denied;
      const r = await runNlReport(s, question);
      if (!r.result) return fail('The key owner cannot see that data.');
      return ok({ title: r.result.name, from: r.result.from, to: r.result.to, columns: r.result.columns.map((c) => c.label), rows: r.result.rows, totals: r.result.totals });
    },
  );

  server.registerTool(
    'create_task',
    {
      title: 'Create a task',
      description: 'Create a task for the API key owner, optionally on a lead. Safe write: it only adds a task, and it is audited.',
      inputSchema: {
        title: z.string().trim().min(2).max(200),
        leadCode: z.string().regex(/^[A-Za-z]-?\d{3,8}$/).optional(),
        dueAt: z.iso.datetime({ offset: true }).optional(),
        type: z.enum(['callback', 'follow_up', 'meeting', 'document', 'custom']).default('follow_up'),
        priority: z.enum(['low', 'normal', 'high']).default('normal'),
      },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async (input) => {
      const denied = guard(ctx, 'leads:write', 'tasks', 'create');
      if (denied) return denied;
      const r = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
        let leadId: string | null = null;
        let contactId: string | null = null;
        if (input.leadCode) {
          const [l] = await tx.select({ id: leads.id, contactId: leads.contactId }).from(leads).where(and(eq(leads.code, input.leadCode.toUpperCase()), leadVisibleWhere(s))).limit(1);
          if (!l) return null;
          leadId = l.id;
          contactId = l.contactId;
        }
        const due = input.dueAt ? new Date(input.dueAt) : new Date(Date.now() + 24 * 3600_000);
        const [t] = await tx
          .insert(tasks)
          .values({ organisationId: s.orgId, type: input.type, title: input.title, assigneeId: s.userId, leadId, contactId, dueAt: due, priority: input.priority, status: 'open', source: 'mcp', createdBy: s.userId, updatedBy: s.userId })
          .returning({ id: tasks.id });
        await writeAudit(tx, { orgId: s.orgId, actorType: 'api_key', actorId: ctx.principal.keyId, action: 'create', entityType: 'tasks', entityId: t!.id, summary: `MCP created task "${input.title}"`, ip: ctx.ip, userAgent: ctx.userAgent, meta: { via: 'mcp', actingFor: s.userId } });
        return { id: t!.id, dueAt: due.toISOString() };
      });
      if (!r) return fail(`No lead ${input.leadCode} that ${s.fullName} can see.`);
      return ok({ created: true, taskId: r.id, dueAt: r.dueAt });
    },
  );

  server.registerTool(
    'add_note',
    {
      title: 'Add a note to a lead',
      description: 'Add a note to a lead\'s timeline as the API key owner. Safe write: it only adds a note, and it is audited.',
      inputSchema: { leadCode: z.string().regex(/^[A-Za-z]-?\d{3,8}$/), body: z.string().trim().min(1).max(2000) },
      annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false },
    },
    async ({ leadCode, body }) => {
      const denied = guard(ctx, 'leads:write', 'leads', 'create');
      if (denied) return denied;
      const r = await withOrg({ orgId: s.orgId, userId: s.userId }, async (tx) => {
        const [l] = await tx.select({ id: leads.id, contactId: leads.contactId, code: leads.code }).from(leads).where(and(eq(leads.code, leadCode.toUpperCase()), leadVisibleWhere(s, 'create'))).limit(1);
        if (!l) return null;
        const item = await recordActivity(tx, { orgId: s.orgId, type: 'note', subjectType: 'lead', subjectId: l.id, leadId: l.id, contactId: l.contactId, actorUserId: s.userId, title: 'Note', body, meta: { via: 'mcp', apiKeyId: ctx.principal.keyId } });
        await writeAudit(tx, { orgId: s.orgId, actorType: 'api_key', actorId: ctx.principal.keyId, action: 'create', entityType: 'activities', entityId: item.id, summary: `MCP added a note to ${l.code}`, ip: ctx.ip, userAgent: ctx.userAgent, meta: { via: 'mcp', actingFor: s.userId } });
        return { id: item.id, code: l.code };
      });
      if (!r) return fail(`No lead ${leadCode} that ${s.fullName} can add notes to.`);
      return ok({ created: true, noteId: r.id, lead: r.code });
    },
  );

  return server;
}

export const MCP_TOOLS = ['search_listings', 'search_leads', 'get_lead', 'list_my_tasks', 'ask_report', 'create_task', 'add_note'] as const;
