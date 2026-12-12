// Signed cache expiry for jobs that run outside Next (scheduled publishing). Body: { tags: string[] }.
import { revalidateTag } from 'next/cache';
import { NextResponse, type NextRequest } from 'next/server';
import { verifyRevalidateSignature } from '@/modules/cms/revalidate';

export async function POST(req: NextRequest): Promise<Response> {
  const body = await req.text();
  if (body.length > 20_000 || !verifyRevalidateSignature(body, req.headers.get('x-revalidate-signature'))) {
    return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  }
  let tags: unknown;
  try {
    tags = (JSON.parse(body) as { tags?: unknown }).tags;
  } catch {
    return NextResponse.json({ error: 'bad json' }, { status: 400 });
  }
  if (!Array.isArray(tags) || tags.some((t) => typeof t !== 'string' || t.length > 200)) return NextResponse.json({ error: 'bad tags' }, { status: 400 });
  for (const t of tags as string[]) revalidateTag(t, { expire: 0 });
  return NextResponse.json({ ok: true, count: tags.length });
}
