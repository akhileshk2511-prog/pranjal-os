// Tenancy, users, RBAC, auth support, audit, approvals, custom fields.
import { sql } from 'drizzle-orm';
import { boolean, date, index, inet, integer, jsonb, pgTable, text, time, uniqueIndex, uuid } from 'drizzle-orm/pg-core';
import { appendOnlyColumns, latLng, live, tenantColumns, tstz } from './_columns';

import {
  actorType, appModule, approvalKind, approvalStatus, auditAction, dataScope, fieldAccess, fieldType, otpPurpose,
  permAction, teamKind, userAvailability,
} from './enums';



export const organisationDomains = pgTable(
  'organisation_domains',
  {
    ...tenantColumns(),
    domain: text().notNull(),
    isPrimary: boolean().notNull().default(false),
    verifiedAt: tstz(),
  },
  (t) => [uniqueIndex().on(t.domain).where(live)],
);

export const branches = pgTable(
  'branches',
  {
    ...tenantColumns(),
    name: text().notNull(),
    code: text().notNull(),
    address: text(),
    city: text().notNull().default('Mumbai'),
    phone: text(),
    ...latLng(),
    workingHours: jsonb().$type<Record<string, { open: string; close: string } | null>>().notNull().default({}),
    isHeadOffice: boolean().notNull().default(false),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.code)],
);

export const roles = pgTable(
  'roles',
  {
    ...tenantColumns(),
    key: text().notNull(), // director, sales_manager, agent, caller, front_desk, accounts, content_editor, super_admin
    name: text().notNull(),
    description: text(),
    isSystem: boolean().notNull().default(false),
    defaultScope: dataScope().notNull().default('own'),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.key)],
);

export const users = pgTable(
  'users',
  {
    ...tenantColumns(),
    authUserId: uuid(), // Supabase auth.users.id (null in local-auth fallback)
    email: text().notNull(),
    phone: text(),
    fullName: text().notNull(),
    displayName: text(),
    avatarUrl: text(),
    title: text(),
    roleId: uuid().notNull().references(() => roles.id),
    branchId: uuid().references(() => branches.id),
    managerId: uuid(),
    languages: text().array().notNull().default(sql`'{}'::text[]`),
    skills: text().array().notNull().default(sql`'{}'::text[]`),
    territoryIds: uuid().array().notNull().default(sql`'{}'::uuid[]`), // micro_markets
    availability: userAvailability().notNull().default('available'),
    isActive: boolean().notNull().default(true),
    isSuperAdmin: boolean().notNull().default(false), // The Plugin staff
    twoFactorEnabled: boolean().notNull().default(false),
    locale: text().notNull().default('en'),
    lastSeenAt: tstz(),
    settings: jsonb().$type<Record<string, unknown>>().notNull().default({}),
  },
  (t) => [
    uniqueIndex().on(t.organisationId, t.email).where(live),
    uniqueIndex().on(t.authUserId),
    index().on(t.organisationId, t.roleId),
    index().on(t.organisationId, t.managerId),
    index().on(t.organisationId, t.availability, t.isActive),
  ],
);

export const teams = pgTable(
  'teams',
  {
    ...tenantColumns(),
    name: text().notNull(),
    kind: teamKind().notNull(),
    branchId: uuid().references(() => branches.id),
    parentTeamId: uuid(),
    managerUserId: uuid().references(() => users.id),
  },
  (t) => [index().on(t.organisationId, t.branchId)],
);

export const teamMembers = pgTable(
  'team_members',
  {
    ...tenantColumns(),
    teamId: uuid().notNull().references(() => teams.id, { onDelete: 'cascade' }),
    userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
    isLead: boolean().notNull().default(false),
  },
  (t) => [uniqueIndex().on(t.teamId, t.userId), index().on(t.organisationId, t.userId)],
);

export const rolePermissions = pgTable(
  'role_permissions',
  {
    ...tenantColumns(),
    roleId: uuid().notNull().references(() => roles.id, { onDelete: 'cascade' }),
    module: appModule().notNull(),
    action: permAction().notNull(),
    scope: dataScope().notNull().default('own'),
  },
  (t) => [uniqueIndex().on(t.roleId, t.module, t.action)],
);

export const fieldPermissions = pgTable(
  'field_permissions',
  {
    ...tenantColumns(),
    roleId: uuid().notNull().references(() => roles.id, { onDelete: 'cascade' }),
    entity: text().notNull(), // e.g. contacts
    field: text().notNull(), // e.g. primary_phone
    access: fieldAccess().notNull(),
  },
  (t) => [uniqueIndex().on(t.roleId, t.entity, t.field)],
);

/** Device sessions for "session management and remote revoke"; also the store for the local-auth fallback. */
export const userSessions = pgTable(
  'user_sessions',
  {
    ...tenantColumns(),
    userId: uuid().notNull().references(() => users.id, { onDelete: 'cascade' }),
    tokenHash: text(), // only used by local-auth fallback
    device: text(),
    ip: inet(),
    userAgent: text(),
    lastActiveAt: tstz().notNull().defaultNow(),
    expiresAt: tstz(),
    revokedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.userId), uniqueIndex().on(t.tokenHash)],
);

/** Local-auth fallback only (no Supabase). */
export const userCredentials = pgTable('user_credentials', {
  ...tenantColumns(),
  userId: uuid().notNull().unique().references(() => users.id, { onDelete: 'cascade' }),
  passwordHash: text().notNull(),
  totpSecretEncrypted: text(),
});

export const otpChallenges = pgTable(
  'otp_challenges',
  {
    ...appendOnlyColumns(),
    phone: text().notNull(),
    purpose: otpPurpose().notNull(),
    codeHash: text().notNull(),
    attempts: integer().notNull().default(0),
    expiresAt: tstz().notNull(),
    consumedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.phone, t.purpose)],
);

export const apiKeys = pgTable(
  'api_keys',
  {
    ...tenantColumns(),
    name: text().notNull(),
    prefix: text().notNull(),
    keyHash: text().notNull(),
    scopes: text().array().notNull().default(sql`'{}'::text[]`),
    lastUsedAt: tstz(),
    expiresAt: tstz(),
    revokedAt: tstz(),
  },
  (t) => [uniqueIndex().on(t.prefix)],
);

/** Append-only. Never soft-deleted; retention handled by a scheduled job. */
export const auditLogs = pgTable(
  'audit_logs',
  {
    ...appendOnlyColumns(),
    actorType: actorType().notNull(),
    actorId: uuid(),
    action: auditAction().notNull(),
    entityType: text().notNull(),
    entityId: uuid(),
    summary: text(),
    changes: jsonb().$type<Record<string, { from: unknown; to: unknown }>>(),
    meta: jsonb().$type<Record<string, unknown>>(),
    ip: inet(),
    userAgent: text(),
    requestId: text(),
  },
  (t) => [
    index().on(t.organisationId, t.entityType, t.entityId, t.createdAt),
    index().on(t.organisationId, t.actorId, t.createdAt),
    index().on(t.organisationId, t.action, t.createdAt),
  ],
);

export const approvalRequests = pgTable(
  'approval_requests',
  {
    ...tenantColumns(),
    kind: approvalKind().notNull(),
    entityType: text().notNull(),
    entityId: uuid().notNull(),
    requestedBy: uuid().notNull().references(() => users.id),
    approverId: uuid().references(() => users.id),
    status: approvalStatus().notNull().default('pending'),
    payload: jsonb().$type<Record<string, unknown>>().notNull().default({}),
    note: text(),
    decidedAt: tstz(),
  },
  (t) => [index().on(t.organisationId, t.status, t.approverId), index().on(t.organisationId, t.entityType, t.entityId)],
);

export const customFieldDefinitions = pgTable(
  'custom_field_definitions',
  {
    ...tenantColumns(),
    entity: text().notNull(), // leads, contacts, listings, deals ...
    key: text().notNull(),
    label: text().notNull(),
    type: fieldType().notNull(),
    options: jsonb().$type<{ value: string; label: string }[]>(),
    required: boolean().notNull().default(false),
    position: integer().notNull().default(0),
    isActive: boolean().notNull().default(true),
  },
  (t) => [uniqueIndex().on(t.organisationId, t.entity, t.key)],
);

export const holidays = pgTable(
  'holidays',
  {
    ...tenantColumns(),
    branchId: uuid().references(() => branches.id),
    date: date().notNull(),
    name: text().notNull(),
    startsAt: time(),
    endsAt: time(),
  },
  (t) => [index().on(t.organisationId, t.date)],
);
