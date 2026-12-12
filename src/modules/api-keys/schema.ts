import { z } from 'zod';
import { API_SCOPES } from './service';

export const createKeySchema = z.object({
  name: z.string().trim().min(2, 'Give the key a name, for example "Website form"').max(80),
  scopes: z.array(z.enum(API_SCOPES)).min(1, 'Pick at least one scope'),
  expiresInDays: z.number().int().min(0).max(730).default(0),
});

export const revokeKeySchema = z.object({ id: z.uuid() });
