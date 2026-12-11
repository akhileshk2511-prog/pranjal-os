// STUB. Supabase Auth adapter, planned for go-live (see docs/plan/decisions.md, auth ADR).
// Implementation outline:
//   - signInWithPassword / magic link / phone OTP / Google via @supabase/ssr createServerClient with cookie handlers.
//   - resolveSession: supabase.auth.getUser() then load users row by auth_user_id (users.authUserId) with ownerDb(),
//     and build the same Session shape as the local adapter (permissions from role_permissions).
//   - revokeSession: auth.admin.signOut(jwt, 'others') plus user_sessions.revokedAt for the device list.
// Selected with AUTH_ADAPTER=supabase once implemented. Until then the local adapter is used everywhere.
export {};
