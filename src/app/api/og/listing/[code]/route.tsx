import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { ImageResponse } from 'next/og';
import sharp from 'sharp';
import { storage } from '@/integrations/storage';
import { formatArea, formatBhk } from '@/lib/format';
import { priceLabel } from '@/components/site/price-tag';
import { getSiteOrg } from '@/modules/site/org';
import { listingCardByCode } from '@/modules/site/search-queries';

const MEDIA_PREFIX = '/api/media/public-media/';

/**
 * Loads the cover photo as a JPEG data URL. next/og refuses to fetch local addresses (SSRF guard) and
 * cannot decode WebP or AVIF, so read the bytes directly and re-encode with sharp.
 */
async function coverDataUrl(src: string): Promise<string | null> {
  try {
    let body: Buffer | null = null;
    if (src.startsWith('/seed/')) {
      const name = src.slice('/seed/'.length);
      if (!/^[a-z0-9/_-]+\.(jpe?g|png|webp)$/i.test(name) || name.includes('..')) return null;
      body = await readFile(join(process.cwd(), 'public', 'seed', name));
    } else if (src.startsWith(MEDIA_PREFIX)) {
      body = (await storage().get('public-media', decodeURIComponent(src.slice(MEDIA_PREFIX.length))))?.body ?? null;
    }
    if (!body) return null;
    const jpg = await sharp(body).resize(660, 630, { fit: 'cover' }).jpeg({ quality: 75 }).toBuffer();
    return `data:image/jpeg;base64,${jpg.toString('base64')}`;
  } catch {
    return null;
  }
}

const SIZE = { width: 1200, height: 630 };

/** Share image for one listing: cover photo, price, BHK, carpet area, locality and the agency name. */
export async function GET(_req: Request, ctx: RouteContext<'/api/og/listing/[code]'>): Promise<Response> {
  const { code } = await ctx.params;
  const [l, org] = await Promise.all([listingCardByCode(code), getSiteOrg()]);
  if (!l) return new Response('Not found', { status: 404 });
  const facts = [l.bhk ? formatBhk(l.bhk) : null, l.carpetSqft ? formatArea(l.carpetSqft, 'carpet') : null, l.localityName].filter(Boolean).join(' · ');
  const photo = l.image ? await coverDataUrl(l.image.src) : null;
  return new ImageResponse(
    (
      <div style={{ display: 'flex', width: '100%', height: '100%', background: '#ffffff', fontFamily: 'sans-serif' }}>
        {photo ? (
          // eslint-disable-next-line @next/next/no-img-element -- next/og renders plain <img> only
          <img src={photo} alt="" width={660} height={630} style={{ objectFit: 'cover', width: 660, height: 630 }} />
        ) : (
          <div style={{ width: 660, height: 630, background: '#f3f4f6' }} />
        )}
        <div style={{ display: 'flex', flexDirection: 'column', justifyContent: 'space-between', padding: 48, width: 540 }}>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
            <div style={{ fontSize: 56, fontWeight: 700, color: '#A10129' }}>{priceLabel(l)}</div>
            <div style={{ fontSize: 34, color: '#0E1726', lineHeight: 1.2 }}>{l.title}</div>
            <div style={{ fontSize: 26, color: '#5B6675' }}>{facts}</div>
          </div>
          <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
            <div style={{ fontSize: 30, fontWeight: 700, color: '#A10129' }}>{org.name}</div>
            {org.maharera ? <div style={{ fontSize: 20, color: '#5B6675' }}>{`MahaRERA ${org.maharera.number}`}</div> : null}
            <div style={{ fontSize: 20, color: '#5B6675' }}>{`Ref ${l.code}`}</div>
          </div>
        </div>
      </div>
    ),
    { ...SIZE, headers: { 'cache-control': 'public, max-age=3600, s-maxage=86400' } },
  );
}
