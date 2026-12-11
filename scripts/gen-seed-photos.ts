// Generates labelled placeholder photos for seed listings (never real property photos).
// Usage: pnpm seed:photos   -> public/seed/photos/*.jpg + manifest.json
import { mkdirSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import sharp from 'sharp';

const OUT = join(process.cwd(), 'public/seed/photos');
const W = 1600;
const H = 1067;

const ROOMS: { tag: string; label: string }[] = [
  { tag: 'living', label: 'Living room' },
  { tag: 'bedroom_1', label: 'Master bedroom' },
  { tag: 'bedroom_2', label: 'Bedroom 2' },
  { tag: 'kitchen', label: 'Kitchen' },
  { tag: 'bathroom', label: 'Bathroom' },
  { tag: 'balcony', label: 'Balcony' },
  { tag: 'view', label: 'View from window' },
  { tag: 'building', label: 'Building exterior' },
  { tag: 'amenity', label: 'Clubhouse' },
  { tag: 'office', label: 'Office floor' },
];
// Soft, brand-neutral palettes (warm stone, sea, sage, sand)
const PALETTES: [string, string][] = [
  ['#E9E4DC', '#C9BFAF'],
  ['#E3ECF3', '#B7CBDB'],
  ['#E5EBE3', '#BCCBB7'],
  ['#F1E9DD', '#D8C3A5'],
];

mkdirSync(OUT, { recursive: true });
const manifest: { file: string; tag: string; label: string; width: number; height: number; blurDataUrl: string }[] = [];
let n = 0;
for (const room of ROOMS) {
  for (const [a, b] of PALETTES) {
    n += 1;
    const file = `placeholder-${String(n).padStart(2, '0')}-${room.tag}.jpg`;
    const svg = `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}">
  <defs><linearGradient id="g" x1="0" y1="0" x2="1" y2="1"><stop offset="0" stop-color="${a}"/><stop offset="1" stop-color="${b}"/></linearGradient></defs>
  <rect width="100%" height="100%" fill="url(#g)"/>
  <rect x="0" y="${H * 0.62}" width="${W}" height="${H * 0.38}" fill="#000" fill-opacity="0.05"/>
  <rect x="${W * 0.18}" y="${H * 0.18}" width="${W * 0.28}" height="${H * 0.34}" rx="8" fill="#fff" fill-opacity="0.35"/>
  <rect x="${W * 0.54}" y="${H * 0.18}" width="${W * 0.28}" height="${H * 0.34}" rx="8" fill="#fff" fill-opacity="0.35"/>
  <text x="50%" y="${H * 0.76}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="72" font-weight="700" fill="#3B4452">${room.label}</text>
  <text x="50%" y="${H * 0.84}" text-anchor="middle" font-family="Helvetica, Arial, sans-serif" font-size="36" fill="#5B6675">Placeholder photo, not the actual property</text>
</svg>`;
    const buf = await sharp(Buffer.from(svg)).jpeg({ quality: 72, mozjpeg: true }).toBuffer();
    writeFileSync(join(OUT, file), buf);
    const tiny = await sharp(buf).resize(16, 11).jpeg({ quality: 50 }).toBuffer();
    manifest.push({ file, tag: room.tag, label: room.label, width: W, height: H, blurDataUrl: `data:image/jpeg;base64,${tiny.toString('base64')}` });
  }
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${manifest.length} placeholder photos to public/seed/photos`);
