// Server-side realtime factory. REALTIME_ADAPTER=sse (default) | supabase.
import { sseAdapter, ssePresence } from './sse';
import { supabaseAdapter } from './supabase';
import type { PresenceStore, RealtimeServerAdapter } from './types';

export type { PresenceMember, PresenceStore, RealtimeEvent, RealtimeServerAdapter, Topic } from './types';
export { isTopic } from './types';

export function realtimeAdapter(): RealtimeServerAdapter {
  return process.env.REALTIME_ADAPTER === 'supabase' ? supabaseAdapter : sseAdapter;
}

/** Presence for the SSE path. With Supabase, clients use Realtime Presence directly (see lib/realtime/client). */
export function presenceStore(): PresenceStore {
  return ssePresence;
}
