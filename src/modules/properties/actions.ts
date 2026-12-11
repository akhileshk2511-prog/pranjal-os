'use server';
import { z } from 'zod';
import { requireSession } from '@/lib/auth';
import { can } from '@/lib/rbac';
import { propertyDetail, type PropertyDetail } from './queries';

export async function fetchPropertyDetail(id: string): Promise<PropertyDetail | null> {
  const parsed = z.uuid().safeParse(id);
  if (!parsed.success) return null;
  const session = await requireSession();
  if (!can(session, 'properties', 'view')) return null;
  return propertyDetail(session, parsed.data);
}
