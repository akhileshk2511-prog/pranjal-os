'use server';
import { and, eq, isNull } from 'drizzle-orm';
import { apiKeys } from '@/db/schema';
import { action, ActionError } from '@/lib/action';
import { createKeySchema, revokeKeySchema } from './schema';
import { generateApiKey } from './service';

/** Creates a key. The full key is returned exactly once; only the hash is stored. */
export const createApiKey = action(
  { module: 'api_keys', perm: 'create', input: createKeySchema },
  async ({ tx, session, input, audit }) => {
    const k = generateApiKey();
    const expiresAt = input.expiresInDays ? new Date(Date.now() + input.expiresInDays * 86_400_000) : null;
    const [row] = await tx
      .insert(apiKeys)
      .values({
        organisationId: session.orgId,
        name: input.name,
        prefix: k.prefix,
        keyHash: k.hash,
        scopes: [...new Set(input.scopes)],
        expiresAt,
        createdBy: session.userId,
        updatedBy: session.userId,
      })
      .returning({ id: apiKeys.id });
    await audit({
      action: 'create',
      entityType: 'api_keys',
      entityId: row!.id,
      summary: `Created API key ${input.name} (pos_${k.prefix})`,
      changes: { scopes: { from: null, to: input.scopes } },
    });
    return { id: row!.id, key: k.key, prefix: k.prefix };
  },
);

export const revokeApiKey = action(
  { module: 'api_keys', perm: 'delete', input: revokeKeySchema },
  async ({ tx, session, input, audit }) => {
    const [row] = await tx
      .update(apiKeys)
      .set({ revokedAt: new Date(), updatedBy: session.userId })
      .where(and(eq(apiKeys.id, input.id), isNull(apiKeys.revokedAt), isNull(apiKeys.deletedAt)))
      .returning({ id: apiKeys.id, name: apiKeys.name });
    if (!row) throw new ActionError('Key not found or already revoked');
    await audit({ action: 'delete', entityType: 'api_keys', entityId: row.id, summary: `Revoked API key ${row.name}` });
    return { id: row.id };
  },
);
