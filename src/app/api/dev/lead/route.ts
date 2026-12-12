// Dev only. POST /api/dev/lead { name, phone, intent? } runs the real website capture path (captureLead) for the
// signed-in user's org, so e2e tests can check a website enquiry reaches the pipeline board live.
// Use fake numbers only (+91 90000 0XXXX). Returns 404 in production.
import { z } from 'zod';
import { getSession } from '@/lib/auth';
import { captureLead } from '@/modules/leads/capture';
import { devToolsEnabled } from '@/lib/dev-tools';

const Body = z.object({
  name: z.string().trim().min(2).max(120),
  phone: z.string().trim().regex(/^(\+91)?\s?9000\d{6}$|^(\+91)?\s?90000\s?\d{5}$/, 'Use a fake +91 90000 number'),
  intent: z.enum(['buy', 'rent']).default('rent'),
});

export async function POST(req: Request): Promise<Response> {
  if (!devToolsEnabled()) return new Response('Not found', { status: 404 });
  const session = await getSession();
  if (!session) return new Response('Unauthorised', { status: 401 });
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return Response.json({ error: parsed.error.issues[0]?.message ?? 'Invalid body' }, { status: 400 });
  const res = await captureLead({
    orgId: session.orgId,
    source: 'website',
    kind: 'enquiry',
    name: parsed.data.name,
    phone: parsed.data.phone,
    intent: parsed.data.intent,
    message: 'Dev enquiry from the e2e suite',
    consent: { purposes: ['data_processing', 'calls'], text: 'Dev test consent' },
  });
  return Response.json(res);
}
