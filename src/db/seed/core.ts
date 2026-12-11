// Core seed: organisation, branch, micro-markets, roles + permissions, teams, demo users.
// All people except the two directors are obviously fake. Phones are +91 90000 0XXXX, emails @example.com.
import { sql } from 'drizzle-orm';
import type { PostgresJsDatabase } from 'drizzle-orm/postgres-js';
import * as schema from '@/db/schema';
import { hashPassword } from '@/lib/auth/crypto';
import type { RoleKey } from '@/lib/auth/types';
import { DEFAULT_FIELD_RULES, DEFAULT_PERMISSIONS, ROLE_META } from '@/lib/rbac/matrix';

type SeedDb = PostgresJsDatabase<typeof schema>;
const {
  organisations, organisationDomains, branches, microMarkets, roles, rolePermissions, fieldPermissions,
  users, userCredentials, teams, teamMembers,
} = schema;

export const ORG_SLUG = 'pranjal-properties';

const phone = (n: number) => `+9190000${String(n).padStart(5, '0')}`;

export interface DemoUser {
  key: string;
  fullName: string;
  email: string;
  phone: string;
  role: RoleKey;
  title: string;
  languages: string[];
  isSuperAdmin?: boolean;
}

export const DEMO_USERS: DemoUser[] = [
  { key: 'meghna', fullName: 'Meghna Gupta', email: 'meghna@example.com', phone: phone(1), role: 'director', title: 'Director', languages: ['en', 'hi', 'mr'] },
  { key: 'roshan', fullName: 'Roshan Gupta', email: 'roshan@example.com', phone: phone(2), role: 'director', title: 'Director', languages: ['en', 'hi', 'mr'] },
  { key: 'manager', fullName: 'Sameer Samplemanager', email: 'manager@example.com', phone: phone(3), role: 'sales_manager', title: 'Sales manager', languages: ['en', 'hi'] },
  { key: 'asha', fullName: 'Asha Testagent', email: 'asha@example.com', phone: phone(11), role: 'agent', title: 'Property consultant', languages: ['en', 'hi'] },
  { key: 'ravi', fullName: 'Ravi Demoagent', email: 'ravi@example.com', phone: phone(12), role: 'agent', title: 'Property consultant', languages: ['en', 'hi', 'mr'] },
  { key: 'neha', fullName: 'Neha Sampleagent', email: 'neha@example.com', phone: phone(13), role: 'agent', title: 'Commercial consultant', languages: ['en', 'hi'] },
  { key: 'caller1', fullName: 'Caller One Demo', email: 'caller1@example.com', phone: phone(21), role: 'caller', title: 'Tele-caller', languages: ['hi', 'en'] },
  { key: 'caller2', fullName: 'Caller Two Demo', email: 'caller2@example.com', phone: phone(22), role: 'caller', title: 'Tele-caller', languages: ['hi', 'mr'] },
  { key: 'caller3', fullName: 'Caller Three Demo', email: 'caller3@example.com', phone: phone(23), role: 'caller', title: 'Tele-caller', languages: ['hi', 'en'] },
  { key: 'caller4', fullName: 'Caller Four Demo', email: 'caller4@example.com', phone: phone(24), role: 'caller', title: 'Tele-caller', languages: ['mr', 'hi'] },
  { key: 'caller5', fullName: 'Caller Five Demo', email: 'caller5@example.com', phone: phone(25), role: 'caller', title: 'Tele-caller', languages: ['hi', 'en'] },
  { key: 'frontdesk', fullName: 'Farah Frontdesk Demo', email: 'frontdesk@example.com', phone: phone(31), role: 'front_desk', title: 'Front desk', languages: ['en', 'hi', 'mr'] },
  { key: 'accounts', fullName: 'Arun Accounts Demo', email: 'accounts@example.com', phone: phone(32), role: 'accounts', title: 'Accounts', languages: ['en'] },
  { key: 'content', fullName: 'Chitra Content Demo', email: 'content@example.com', phone: phone(33), role: 'content_editor', title: 'Content editor', languages: ['en', 'hi'] },
  { key: 'plugin', fullName: 'Plugin Admin Demo', email: 'admin@theplugin.example.com', phone: phone(91), role: 'super_admin', title: 'Platform admin, The Plugin', languages: ['en'], isSuperAdmin: true },
];

// Approximate centres. Andheri West children carry parentId; the rest are top-level markets.
const ANDHERI_WEST = { name: 'Andheri West', slug: 'andheri-west', lat: 19.1364, lng: 72.8296, pincodes: ['400053', '400058', '400061'] };
const ANDHERI_CHILDREN = [
  { name: 'Lokhandwala', slug: 'lokhandwala', lat: 19.143, lng: 72.825 },
  { name: 'Oshiwara', slug: 'oshiwara', lat: 19.149, lng: 72.835 },
  { name: 'Versova', slug: 'versova', lat: 19.131, lng: 72.815 },
  { name: 'Four Bungalows', slug: 'four-bungalows', lat: 19.129, lng: 72.823 },
  { name: 'Seven Bungalows', slug: 'seven-bungalows', lat: 19.13, lng: 72.818 },
  { name: 'Veera Desai Road', slug: 'veera-desai-road', lat: 19.138, lng: 72.837 },
  { name: 'Yari Road', slug: 'yari-road', lat: 19.135, lng: 72.812 },
  { name: 'Azad Nagar', slug: 'azad-nagar', lat: 19.129, lng: 72.839 },
  { name: 'D.N. Nagar', slug: 'dn-nagar', lat: 19.125, lng: 72.832 },
  { name: 'JVLR', slug: 'jvlr', lat: 19.144, lng: 72.842 },
];
const OTHER_MARKETS = [
  { name: 'Jogeshwari West', slug: 'jogeshwari-west', lat: 19.138, lng: 72.846, pincodes: ['400102'] },
  { name: 'Goregaon West', slug: 'goregaon-west', lat: 19.165, lng: 72.843, pincodes: ['400104', '400062'] },
  { name: 'Juhu', slug: 'juhu', lat: 19.1075, lng: 72.8263, pincodes: ['400049'] },
  { name: 'Santacruz West', slug: 'santacruz-west', lat: 19.081, lng: 72.837, pincodes: ['400054'] },
  { name: 'Kandivali West', slug: 'kandivali-west', lat: 19.204, lng: 72.841, pincodes: ['400067'] },
];

/** Empties every table in public (TRUNCATE does not fire the append-only row triggers). */
export async function truncateAll(db: SeedDb): Promise<void> {
  const rows = await db.execute<{ tablename: string }>(sql`select t.tablename from pg_tables t where t.schemaname = 'public' and not exists (select 1 from pg_depend d join pg_class c on c.oid = d.objid where c.relname = t.tablename and c.relnamespace = 'public'::regnamespace and d.deptype = 'e')`);
  const names = rows.map((r) => `"${r.tablename}"`).join(', ');
  if (names) await db.execute(sql.raw(`TRUNCATE ${names} RESTART IDENTITY CASCADE`));
}

export interface CoreSeedResult {
  orgId: string;
  branchId: string;
  userIds: Record<string, string>;
  roleIds: Record<RoleKey, string>;
  marketIds: Record<string, string>;
}

export async function seedCore(db: SeedDb, demoPassword: string): Promise<CoreSeedResult> {
  const [org] = await db
    .insert(organisations)
    .values({
      name: 'Pranjal Properties',
      slug: ORG_SLUG,
      legalName: 'Pranjal Properties',
      reraNumber: 'A51800000756',
      status: 'active',
      settings: {
        address: 'Shop 4, Aster, Evershine Park, Prathamesh Complex, Veera Desai Road, Andheri West, Mumbai 400053',
        maharera: { holder: 'Roshan Gupta', number: 'A51800000756', kind: 'agent' },
        claims: { note: 'Per Pranjal', established: 2007, partners: '50+', largestDeal: '₹50 Cr', credai: true },
        services: ['Buy', 'Sell', 'Rent', 'Lease', 'New projects'],
        workingHours: { mon: ['10:00', '20:00'], tue: ['10:00', '20:00'], wed: ['10:00', '20:00'], thu: ['10:00', '20:00'], fri: ['10:00', '20:00'], sat: ['10:00', '20:00'], sun: null },
      },
      branding: { primary: '#015DA1', accent: '#A10129' },
    })
    .returning();
  const orgId = org!.id;

  await db.insert(organisationDomains).values([
    { organisationId: orgId, domain: 'localhost', isPrimary: true, verifiedAt: new Date() },
  ]);

  const hours = { open: '10:00', close: '20:00' };
  const [branch] = await db
    .insert(branches)
    .values({
      organisationId: orgId,
      name: 'Andheri West office',
      code: 'AW',
      address: 'Shop 4, Aster, Evershine Park, Prathamesh Complex, Veera Desai Road, Andheri West, Mumbai 400053',
      lat: 19.1372,
      lng: 72.8365,
      isHeadOffice: true,
      workingHours: { mon: hours, tue: hours, wed: hours, thu: hours, fri: hours, sat: hours, sun: null },
    })
    .returning();
  const branchId = branch!.id;

  // Micro-markets
  const marketIds: Record<string, string> = {};
  const [aw] = await db
    .insert(microMarkets)
    .values({ organisationId: orgId, ...ANDHERI_WEST, isPrimary: true, position: 0 })
    .returning({ id: microMarkets.id });
  marketIds[ANDHERI_WEST.slug] = aw!.id;
  const children = await db
    .insert(microMarkets)
    .values(ANDHERI_CHILDREN.map((m, i) => ({ organisationId: orgId, ...m, parentId: aw!.id, pincodes: ['400053'], isPrimary: true, position: i + 1 })))
    .returning({ id: microMarkets.id, slug: microMarkets.slug });
  const others = await db
    .insert(microMarkets)
    .values(OTHER_MARKETS.map((m, i) => ({ organisationId: orgId, ...m, position: 20 + i })))
    .returning({ id: microMarkets.id, slug: microMarkets.slug });
  for (const m of [...children, ...others]) marketIds[m.slug] = m.id;

  // Roles and permission matrix
  const roleKeys = Object.keys(ROLE_META) as RoleKey[];
  const roleRows = await db
    .insert(roles)
    .values(roleKeys.map((k) => ({ organisationId: orgId, key: k, name: ROLE_META[k].name, description: ROLE_META[k].description, isSystem: true, defaultScope: ROLE_META[k].defaultScope })))
    .returning({ id: roles.id, key: roles.key });
  const roleIds = Object.fromEntries(roleRows.map((r) => [r.key, r.id])) as Record<RoleKey, string>;

  const permRows: (typeof rolePermissions.$inferInsert)[] = [];
  const fieldRows: (typeof fieldPermissions.$inferInsert)[] = [];
  for (const k of roleKeys) {
    for (const [module, actions] of Object.entries(DEFAULT_PERMISSIONS[k])) {
      for (const [act, scope] of Object.entries(actions ?? {})) {
        permRows.push({ organisationId: orgId, roleId: roleIds[k], module: module as typeof rolePermissions.$inferInsert.module, action: act as typeof rolePermissions.$inferInsert.action, scope: scope! });
      }
    }
    for (const [entity, fields] of Object.entries(DEFAULT_FIELD_RULES[k])) {
      for (const [field, access] of Object.entries(fields)) {
        fieldRows.push({ organisationId: orgId, roleId: roleIds[k], entity, field, access });
      }
    }
  }
  for (let i = 0; i < permRows.length; i += 500) await db.insert(rolePermissions).values(permRows.slice(i, i + 500));
  if (fieldRows.length) await db.insert(fieldPermissions).values(fieldRows);

  // Users
  const passwordHash = await hashPassword(demoPassword);
  const userIds: Record<string, string> = {};
  for (const u of DEMO_USERS) {
    const [row] = await db
      .insert(users)
      .values({
        organisationId: orgId,
        email: u.email,
        phone: u.phone,
        fullName: u.fullName,
        displayName: u.fullName.split(' ')[0],
        title: u.title,
        roleId: roleIds[u.role],
        branchId,
        languages: u.languages,
        territoryIds: u.role === 'agent' ? [marketIds.lokhandwala!, marketIds.oshiwara!, marketIds['veera-desai-road']!] : [],
        isSuperAdmin: u.isSuperAdmin ?? false,
      })
      .returning({ id: users.id });
    userIds[u.key] = row!.id;
    await db.insert(userCredentials).values({ organisationId: orgId, userId: row!.id, passwordHash });
  }
  // Reporting lines
  const managerId = userIds.manager!;
  await db.execute(sql`update users set manager_id = ${userIds.meghna} where id = ${managerId}`);
  await db.execute(
    sql`update users set manager_id = ${managerId} where organisation_id = ${orgId} and id in (${sql.join(
      ['asha', 'ravi', 'neha', 'caller1', 'caller2', 'caller3', 'caller4', 'caller5'].map((k) => sql`${userIds[k]}::uuid`),
      sql`, `,
    )})`,
  );

  // Teams
  const [sales, calling, mgmt] = await db
    .insert(teams)
    .values([
      { organisationId: orgId, name: 'Sales', kind: 'sales', branchId, managerUserId: managerId },
      { organisationId: orgId, name: 'Calling floor', kind: 'calling', branchId, managerUserId: managerId },
      { organisationId: orgId, name: 'Directors', kind: 'management', branchId, managerUserId: userIds.meghna },
    ])
    .returning({ id: teams.id });
  const member = (teamId: string, key: string, isLead = false) => ({ organisationId: orgId, teamId, userId: userIds[key]!, isLead });
  await db.insert(teamMembers).values([
    member(mgmt!.id, 'meghna', true),
    member(mgmt!.id, 'roshan', true),
    member(sales!.id, 'manager', true),
    member(sales!.id, 'asha'),
    member(sales!.id, 'ravi'),
    member(sales!.id, 'neha'),
    member(calling!.id, 'manager', true),
    ...['caller1', 'caller2', 'caller3', 'caller4', 'caller5'].map((k) => member(calling!.id, k)),
  ]);

  return { orgId, branchId, userIds, roleIds, marketIds };
}
