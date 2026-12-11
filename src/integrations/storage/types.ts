// Storage adapter contract (architecture.md section 14). Local disk by default, Supabase Storage / S3 / R2 later.
export type Bucket = 'public-media' | 'private-docs' | 'recordings';

export interface PutOptions {
  contentType: string;
  /** Long cache for immutable keys (content addressed or versioned). */
  immutable?: boolean;
}

export interface StoredObject {
  bucket: Bucket;
  key: string;
  size: number;
  contentType: string;
}

export interface StorageAdapter {
  readonly name: 'local' | 'supabase' | 's3';
  put(bucket: Bucket, key: string, body: Buffer, opts: PutOptions): Promise<StoredObject>;
  get(bucket: Bucket, key: string): Promise<{ body: Buffer; contentType: string } | null>;
  delete(bucket: Bucket, key: string): Promise<void>;
  /** URL the browser can load. Public bucket: stable URL. Private buckets: short lived signed URL. */
  url(bucket: Bucket, key: string, opts?: { expiresInSeconds?: number }): string;
}
