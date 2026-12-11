// Storage factory. STORAGE_ADAPTER=local (default) | supabase | s3.
import 'server-only';
import { localStorage } from './local';
import { createS3Storage } from './s3';
import { createSupabaseStorage } from './supabase';
import type { StorageAdapter } from './types';

export type { Bucket, StorageAdapter, StoredObject } from './types';

let instance: StorageAdapter | null = null;

export function storage(): StorageAdapter {
  if (instance) return instance;
  const kind = process.env.STORAGE_ADAPTER ?? 'local';
  instance = kind === 'supabase' ? createSupabaseStorage() : kind === 's3' ? createS3Storage() : localStorage;
  return instance;
}

/** Public URL for a media variant or original key in the public bucket. */
export function publicMediaUrl(key: string): string {
  return storage().url('public-media', key);
}
