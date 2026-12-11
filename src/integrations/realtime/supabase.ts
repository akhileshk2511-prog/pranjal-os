// Supabase Realtime Broadcast adapter. Enable with REALTIME_ADAPTER=supabase (server) and
// NEXT_PUBLIC_REALTIME_ADAPTER=supabase (client) when `supabase start` is running (laptop with Docker).
// Env: NEXT_PUBLIC_SUPABASE_URL, NEXT_PUBLIC_SUPABASE_ANON_KEY, SUPABASE_SERVICE_ROLE_KEY.
// Topics are the same strings as the SSE adapter. Private-channel RLS on realtime.messages comes with M4
// (Broadcast from Database triggers); until then the server sends via the REST broadcast endpoint.
import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { RealtimeEvent, RealtimeServerAdapter, Topic } from './types';

let admin: SupabaseClient | undefined;
let seq = 0;

function adminClient(): SupabaseClient {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !key) throw new Error('Supabase realtime needs NEXT_PUBLIC_SUPABASE_URL and SUPABASE_SERVICE_ROLE_KEY');
  admin ??= createClient(url, key, { auth: { persistSession: false } });
  return admin;
}

export const supabaseAdapter: RealtimeServerAdapter = {
  kind: 'supabase',
  async publish(topic: Topic, event: string, data: unknown) {
    const now = Date.now();
    seq = (seq + 1) % 1_000_000;
    const payload: RealtimeEvent = { id: `${now}-${seq}`, topic, event, data, ts: now };
    const channel = adminClient().channel(topic);
    const res = await channel.httpSend(event, payload);
    if (!res.success) console.error('[realtime] supabase broadcast failed', res);
    await adminClient().removeChannel(channel);
  },
};
