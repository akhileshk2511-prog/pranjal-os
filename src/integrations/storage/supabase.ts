// Supabase Storage adapter (stub). Enabled with STORAGE_ADAPTER=supabase once the laptop stack runs Supabase.
// Implementation plan: @supabase/supabase-js storage.from(bucket).upload(key, body, { contentType, upsert: true }),
// public URL via getPublicUrl for public-media, createSignedUrl for private buckets.
import 'server-only';
import type { StorageAdapter } from './types';

export function createSupabaseStorage(): StorageAdapter {
  throw new Error('Supabase storage adapter is not implemented yet. Set STORAGE_ADAPTER=local.');
}
