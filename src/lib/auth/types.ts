// CONTRACT shared by all M1 lanes. Implementation lives in src/lib/auth (lane A).
import type { appModule, dataScope, permAction } from '@/db/schema';

export type AppModule = (typeof appModule.enumValues)[number];
export type PermAction = (typeof permAction.enumValues)[number];
export type DataScope = (typeof dataScope.enumValues)[number];
export type RoleKey =
  | 'director'
  | 'sales_manager'
  | 'agent'
  | 'caller'
  | 'front_desk'
  | 'accounts'
  | 'content_editor'
  | 'super_admin';

/** Effective permissions: module -> action -> widest scope granted. Missing means denied. */
export type PermissionMap = Partial<Record<AppModule, Partial<Record<PermAction, DataScope>>>>;

export interface Session {
  sessionId: string;
  userId: string;
  orgId: string;
  orgName: string;
  roleKey: RoleKey;
  roleName: string;
  fullName: string;
  email: string;
  avatarUrl: string | null;
  branchId: string | null;
  teamIds: string[];
  isSuperAdmin: boolean;
  locale: 'en' | 'hi' | 'mr';
  permissions: PermissionMap;
  /** Field rules loaded from field_permissions (entity -> field -> access). Undefined means use the role defaults. */
  fieldRules?: FieldRuleMap;
}

export type FieldAccessLevel = 'hidden' | 'masked' | 'read' | 'edit';
export type FieldRuleMap = Record<string, Record<string, FieldAccessLevel>>;

// Agreed exports (lane A implements, other lanes import):
//   '@/lib/auth'  -> getSession(): Promise<Session | null>; requireSession(): Promise<Session> (redirects to /login)
//   '@/lib/rbac'  -> can(session, module, action): boolean; scopeFor(session, module, action): DataScope | null
//   '@/lib/action'-> action({ module, perm, input: zodSchema, audit?, tags? }, handler) returning a server action
