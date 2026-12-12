// Downloads free-licence stock photos (Unsplash License: free to use, no attribution required) and saves them as WebP.
//  - public/seed/photos/placeholder-NN-<tag>.webp + manifest.json: sample photos for the demo listings and blog covers
//  - public/stock/*.webp: site imagery (hero, area tiles, sections)
// Usage: pnpm seed:stock   (needs network access to images.unsplash.com). Sources are listed in public/stock/CREDITS.md.
import { mkdirSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const ROOT = process.cwd();
const SEED = join(ROOT, 'public/seed/photos');
const STOCK = join(ROOT, 'public/stock');

/** 4 photos per room tag, in the order the seed cycles through them. */
const ROOMS: { tag: string; label: string; ids: string[] }[] = [
  { tag: 'living', label: 'Living room', ids: ['1600210492486-724fe5c67fb0', '1600607687644-c7171b42498f', '1600566753086-00f18fb6b3ea', '1600573472550-8090b5e0745e'] },
  { tag: 'bedroom_1', label: 'Master bedroom', ids: ['1560185893-a55cbc8c57e8', '1616594039964-ae9021a400a0', '1595526114035-0d45ed16cfbf', '1631049307264-da0ec9d70304'] },
  { tag: 'bedroom_2', label: 'Bedroom 2', ids: ['1617325247661-675ab4b64ae2', '1522771739844-6a9f6d5f14af', '1600607687939-ce8a6c25118c', '1615874959474-d609969a20ed'] },
  { tag: 'kitchen', label: 'Kitchen', ids: ['1600566752229-250ed79470f8', '1588854337236-6889d631faa8', '1484154218962-a197022b5858', '1556912173-3bb406ef7e77'] },
  { tag: 'bathroom', label: 'Bathroom', ids: ['1584622650111-993a426fbf0a', '1620626011761-996317b8d101', '1507652313519-d4e9174996dd', '1564540583246-934409427776'] },
  { tag: 'balcony', label: 'Terrace', ids: ['1600563438938-a9a27216b4f5', '1599809275671-b5942cabc7a2', '1613490493576-7fde63acd811', '1613977257363-707ba9348227'] },
  { tag: 'view', label: 'View of Mumbai', ids: ['1562979314-bee7453e911c', '1567157577867-05ccb1388e66', '1566552881560-0be862a7c445', '1570168007204-dfb528c6958f'] },
  { tag: 'building', label: 'Building exterior', ids: ['1460317442991-0ec209397118', '1545324418-cc1a3fa10c00', '1515263487990-61b07816b324', '1574362848149-11496d93a7c7'] },
  { tag: 'amenity', label: 'Clubhouse and pool', ids: ['1564013799919-ab600027ffc6', '1576013551627-0cc20b96c2a7', '1600047509807-ba8f99d2cdde', '1512917774080-9991f1c4c750'] },
  { tag: 'office', label: 'Office floor', ids: ['1497366216548-37526070297c', '1497366811353-6870744d04b2', '1486406146926-c627a92ad1ab', '1582407947304-fd86f028f716'] },
];

/** Site imagery: name -> Unsplash id and output width. */
const SITE: Record<string, { id: string; w: number; note: string }> = {
  'mumbai-sealink': { id: '1562979314-bee7453e911c', w: 2400, note: 'Bandra-Worli Sea Link at sunrise' },
  'mumbai-seaface': { id: '1567157577867-05ccb1388e66', w: 1600, note: 'Mumbai sea face promenade' },
  'mumbai-gateway': { id: '1566552881560-0be862a7c445', w: 1600, note: 'Gateway of India from the harbour' },
  'mumbai-gateway-dusk': { id: '1570168007204-dfb528c6958f', w: 1600, note: 'Gateway of India at dusk' },
  'mumbai-cst': { id: '1601961405399-801fb1f34581', w: 1600, note: 'Chhatrapati Shivaji Maharaj Terminus' },
  'interior-lounge': { id: '1611048267451-e6ed903d4a38', w: 2000, note: 'Double-height living room' },
  'interior-living': { id: '1600210492486-724fe5c67fb0', w: 1600, note: 'Living room' },
  'interior-bedroom': { id: '1617325247661-675ab4b64ae2', w: 1600, note: 'Bedroom' },
  'interior-kitchen': { id: '1600566752229-250ed79470f8', w: 1600, note: 'Kitchen' },
  'exterior-villa': { id: '1613977257363-707ba9348227', w: 1600, note: 'Villa with pool' },
  'exterior-tower': { id: '1545324418-cc1a3fa10c00', w: 1600, note: 'Apartment building' },
  'office-floor': { id: '1497366216548-37526070297c', w: 1600, note: 'Office floor' },
};

async function fetchJpeg(id: string, w: number): Promise<Buffer> {
  const url = `https://images.unsplash.com/photo-${id}?w=${w}&q=85&fm=jpg&fit=max`;
  for (let attempt = 1; ; attempt++) {
    const res = await fetch(url);
    if (res.ok) return Buffer.from(await res.arrayBuffer());
    if (attempt >= 3) throw new Error(`${res.status} for ${url}`);
    await new Promise((r) => setTimeout(r, attempt * 1000));
  }
}

async function toWebp(src: Buffer, width: number, height?: number): Promise<{ buf: Buffer; width: number; height: number }> {
  const img = sharp(src).rotate().resize({ width, height, fit: 'cover', position: 'attention', withoutEnlargement: true });
  const buf = await img.webp({ quality: 72, effort: 5 }).toBuffer();
  const meta = await sharp(buf).metadata();
  return { buf, width: meta.width!, height: meta.height! };
}

mkdirSync(SEED, { recursive: true });
mkdirSync(STOCK, { recursive: true });
for (const f of readdirSync(SEED)) if (/\.(jpe?g|webp)$/.test(f)) rmSync(join(SEED, f));

const manifest: { file: string; tag: string; label: string; width: number; height: number; blurDataUrl: string }[] = [];
const credits: string[] = ['# Stock photo credits', '', 'All photos are from Unsplash under the Unsplash License (free for commercial use, no attribution required). Listed here for reference.', ''];
let n = 0;
for (const room of ROOMS) {
  for (const id of room.ids) {
    n += 1;
    const file = `placeholder-${String(n).padStart(2, '0')}-${room.tag}.webp`;
    const { buf, width, height } = await toWebp(await fetchJpeg(id, 1800), 1600, 1067);
    writeFileSync(join(SEED, file), buf);
    const tiny = await sharp(buf).resize(16, 11).webp({ quality: 40 }).toBuffer();
    manifest.push({ file, tag: room.tag, label: room.label, width, height, blurDataUrl: `data:image/webp;base64,${tiny.toString('base64')}` });
    credits.push(`- seed/photos/${file}: https://unsplash.com/photos/${id} (${room.label})`);
    console.log(`${file} ${(buf.length / 1024).toFixed(0)} KB`);
  }
}
writeFileSync(join(SEED, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');

for (const [name, s] of Object.entries(SITE)) {
  const { buf } = await toWebp(await fetchJpeg(s.id, s.w), s.w);
  writeFileSync(join(STOCK, `${name}.webp`), buf);
  credits.push(`- stock/${name}.webp: https://unsplash.com/photos/${s.id} (${s.note})`);
  console.log(`stock/${name}.webp ${(buf.length / 1024).toFixed(0)} KB`);
}
writeFileSync(join(STOCK, 'CREDITS.md'), credits.join('\n') + '\n');
console.log(`wrote ${manifest.length} seed photos and ${Object.keys(SITE).length} site images`);
