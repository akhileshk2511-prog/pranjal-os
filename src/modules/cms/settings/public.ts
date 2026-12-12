// Public site settings, cached for days under the same tag getSiteOrg uses (site:settings).
import 'server-only';
import { cacheLife, cacheTag } from 'next/cache';
import { withOrg } from '@/db/client';
import { siteSettings } from '@/db/schema';
import { parseSettings, type SiteSettings } from './schema';

export const SETTINGS_TAG = 'site:settings';

/** Takes the org id so getSiteOrg can call it without a cycle. */
export async function getSiteSettingsFor(orgId: string): Promise<SiteSettings> {
  'use cache';
  cacheLife('days');
  cacheTag(SETTINGS_TAG);
  const rows = await withOrg({ orgId }, (tx) => tx.select({ key: siteSettings.key, value: siteSettings.value }).from(siteSettings));
  return parseSettings(rows);
}
