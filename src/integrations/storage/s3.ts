// S3 / Cloudflare R2 adapter (stub). Enabled with STORAGE_ADAPTER=s3 and S3_* env keys.
import 'server-only';
import type { StorageAdapter } from './types';

export function createS3Storage(): StorageAdapter {
  throw new Error('S3 storage adapter is not implemented yet. Set STORAGE_ADAPTER=local.');
}
