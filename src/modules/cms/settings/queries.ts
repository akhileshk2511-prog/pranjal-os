import 'server-only';
import type { Tx } from '@/db/client';
import { siteSettings } from '@/db/schema';
import { parseSettings, type SiteSettings } from './schema';

export async function settingsForEdit(tx: Tx): Promise<SiteSettings> {
  return parseSettings(await tx.select({ key: siteSettings.key, value: siteSettings.value }).from(siteSettings));
}
