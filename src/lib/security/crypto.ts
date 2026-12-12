// Encryption at rest for secrets we must read back (webhook secrets, adapter credentials).
// AES-256-GCM with a random 12 byte IV. Sealed values look like `enc:v1:<iv>:<tag>:<ciphertext>` (base64url).
// Key: DATA_ENCRYPTION_KEY (32 bytes, base64 or hex). Outside production, when it is not set, a key is derived
// from AUTH_SECRET with HKDF so local setups work without extra steps. Production refuses to start without it.
import { createCipheriv, createDecipheriv, hkdfSync, randomBytes } from 'node:crypto';

const PREFIX = 'enc:v1:';

function parseKey(raw: string): Buffer | null {
  const t = raw.trim();
  if (/^[0-9a-f]{64}$/i.test(t)) return Buffer.from(t, 'hex');
  const b = Buffer.from(t, 'base64');
  return b.length === 32 ? b : null;
}

let cached: { src: string; key: Buffer } | null = null;

/** The data key. Throws in production when DATA_ENCRYPTION_KEY is missing or malformed. */
export function dataKey(env: NodeJS.ProcessEnv = process.env): Buffer {
  const explicit = env.DATA_ENCRYPTION_KEY;
  const src = explicit ? `k:${explicit}` : `a:${env.AUTH_SECRET ?? ''}`;
  if (cached && cached.src === src) return cached.key;
  let key: Buffer | null = null;
  if (explicit) {
    key = parseKey(explicit);
    if (!key) throw new Error('DATA_ENCRYPTION_KEY must be 32 bytes, as 64 hex characters or base64');
  } else {
    if (env.NODE_ENV === 'production' && env.ALLOW_DERIVED_DATA_KEY !== 'true') throw new Error('DATA_ENCRYPTION_KEY is not set');
    const secret = env.AUTH_SECRET;
    if (!secret || secret.length < 16) throw new Error('AUTH_SECRET is not set');
    key = Buffer.from(hkdfSync('sha256', secret, 'pranjal-os', 'data-encryption-v1', 32));
  }
  cached = { src, key };
  return key;
}

export const isSealed = (v: unknown): v is string => typeof v === 'string' && v.startsWith(PREFIX);

/** Encrypts a string. `aad` binds the value to its context (for example the row id), so it cannot be moved. */
export function seal(plain: string, aad = '', key: Buffer = dataKey()): string {
  const iv = randomBytes(12);
  const c = createCipheriv('aes-256-gcm', key, iv);
  if (aad) c.setAAD(Buffer.from(aad));
  const ct = Buffer.concat([c.update(plain, 'utf8'), c.final()]);
  return `${PREFIX}${iv.toString('base64url')}:${c.getAuthTag().toString('base64url')}:${ct.toString('base64url')}`;
}

/** Decrypts a sealed string. Plain (legacy) values pass through unchanged. Tampered values throw. */
export function open(value: string, aad = '', key: Buffer = dataKey()): string {
  if (!isSealed(value)) return value;
  const [iv, tag, ct] = value.slice(PREFIX.length).split(':');
  if (!iv || !tag || ct === undefined) throw new Error('Malformed sealed value');
  const d = createDecipheriv('aes-256-gcm', key, Buffer.from(iv, 'base64url'));
  if (aad) d.setAAD(Buffer.from(aad));
  d.setAuthTag(Buffer.from(tag, 'base64url'));
  return Buffer.concat([d.update(Buffer.from(ct, 'base64url')), d.final()]).toString('utf8');
}

/** Seals the named string fields of a JSON config object; other fields are left as they are. */
export function sealFields<T extends Record<string, unknown>>(obj: T, fields: readonly string[], key?: Buffer): T {
  const out: Record<string, unknown> = { ...obj };
  for (const f of fields) {
    const v = out[f];
    if (typeof v === 'string' && v && !isSealed(v)) out[f] = seal(v, f, key);
  }
  return out as T;
}

/** Opens the named fields sealed by sealFields. */
export function openFields<T extends Record<string, unknown>>(obj: T, fields: readonly string[], key?: Buffer): T {
  const out: Record<string, unknown> = { ...obj };
  for (const f of fields) {
    const v = out[f];
    if (isSealed(v)) out[f] = open(v, f, key);
  }
  return out as T;
}
