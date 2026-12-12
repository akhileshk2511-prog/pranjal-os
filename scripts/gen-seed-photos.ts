// Generates calm, flat architectural illustrations for seed listings (never real property photos).
// Each image carries a discreet "Sample image" pill so it is never mistaken for the actual property.
// Usage: pnpm seed:photos   -> public/seed/photos/*.webp + manifest.json (offline fallback; pnpm seed:stock uses stock photos instead)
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

// ---------------------------------------------------------------------------
// Palettes: four times of day / wall colours so cards never look identical.
// ---------------------------------------------------------------------------
type Pal = {
  wall: string;
  ceiling: string;
  floor: string;
  floorLine: string;
  sky: [string, string, string];
  sun: { x: number; y: number; r: number; c: string; glow: string } | null;
  seaTop: string;
  seaBot: string;
  cityFar: string;
  cityNear: string;
  night: boolean;
  lamp: number; // 0..1 warm interior lamp glow
  fabric: string;
  fabric2: string;
  accent: string;
  wood: string;
  stone: string;
  pool: number; // opacity of daylight pool on floor
  poolColor: string;
  leaf: string;
  leafDark: string;
  glass: string;
  water: [string, string];
};

const NAVY = '#022B4B';
const BRASS = '#B8975A';
const BRASS_HI = '#D9BD83';

const PALETTES: Pal[] = [
  // Morning, ivory walls
  {
    wall: '#F1ECE3', ceiling: '#F6F2EB', floor: '#D6BF9E', floorLine: '#B99E7B',
    sky: ['#B7D0E2', '#DCE7EC', '#F4E9DA'],
    sun: { x: 0.2, y: 0.32, r: 30, c: '#FFF8EA', glow: '#FFF1D8' },
    seaTop: '#AFC6D2', seaBot: '#8FAEC0', cityFar: '#C6CED3', cityNear: '#A9B4BD',
    night: false, lamp: 0,
    fabric: '#ECE5D9', fabric2: '#DCD1C0', accent: '#8E9E88', wood: '#B48F67', stone: '#E4DED4',
    pool: 0.32, poolColor: '#FFFFFF', leaf: '#7F9479', leafDark: '#5E735F', glass: '#DCE6EA',
    water: ['#A9CDCF', '#7FAFB6'],
  },
  // Midday, sage walls
  {
    wall: '#E1E6DA', ceiling: '#EEF0E8', floor: '#CFB18C', floorLine: '#AF9171',
    sky: ['#8DB5D3', '#C3D9E7', '#EBF1F0'],
    sun: { x: 0.82, y: 0.16, r: 26, c: '#FFFFFF', glow: '#FFFBEF' },
    seaTop: '#82A8BF', seaBot: '#5C88A4', cityFar: '#B8C4CC', cityNear: '#95A5B2',
    night: false, lamp: 0,
    fabric: '#EDE8DD', fabric2: '#D6CCBA', accent: NAVY, wood: '#A9835C', stone: '#E6E2D9',
    pool: 0.26, poolColor: '#FFFFFF', leaf: '#76906F', leafDark: '#56705A', glass: '#D3E2EA',
    water: ['#9ECFD2', '#62A1AE'],
  },
  // Golden hour, sand walls
  {
    wall: '#EBDCC7', ceiling: '#F1E6D6', floor: '#C09D75', floorLine: '#A07E59',
    sky: ['#B9BACB', '#EDC7A2', '#F8DDBA'],
    sun: { x: 0.3, y: 0.86, r: 44, c: '#FFE9C4', glow: '#F7C88E' },
    seaTop: '#DDB79A', seaBot: '#A79089', cityFar: '#C4AC9E', cityNear: '#937F79',
    night: false, lamp: 0.45,
    fabric: '#F0E6D7', fabric2: '#DCC8AE', accent: '#A9825C', wood: '#9E7651', stone: '#E8DDCD',
    pool: 0.34, poolColor: '#FFDDB0', leaf: '#7C8B67', leafDark: '#5C6B4E', glass: '#EBD9C6',
    water: ['#B9C9BF', '#86A6A6'],
  },
  // Dusk, stone walls, navy sky with city lights
  {
    wall: '#DDD6CB', ceiling: '#D6CEC2', floor: '#A88B6D', floorLine: '#876D54',
    sky: [NAVY, '#3B5878', '#D4A48A'],
    sun: null,
    seaTop: '#3E5873', seaBot: '#1C3550', cityFar: '#34506C', cityNear: '#1B334F',
    night: true, lamp: 1,
    fabric: '#ECE4D7', fabric2: '#CDBFAA', accent: '#B08A55', wood: '#8F6B4B', stone: '#DCD4C8',
    pool: 0, poolColor: '#FFD7A0', leaf: '#6B7E64', leafDark: '#4C5E4A', glass: '#9FB1C2',
    water: ['#4F8A98', '#2A5D70'],
  },
];

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
type P = [number, number];
const f = (n: number) => (Math.round(n * 10) / 10).toString();
const pts = (a: P[]) => a.map((p) => `${f(p[0])},${f(p[1])}`).join(' ');
const poly = (a: P[], attrs: string) => `<polygon points="${pts(a)}" ${attrs}/>`;

function hex(c: string): [number, number, number] {
  const n = parseInt(c.slice(1), 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}
function mix(a: string, b: string, t: number): string {
  const x = hex(a);
  const y = hex(b);
  const m = x.map((v, i) => Math.round(v + (y[i]! - v) * t));
  return '#' + m.map((v) => v.toString(16).padStart(2, '0')).join('');
}
const dark = (c: string, t: number) => mix(c, '#1E1A16', t);
const light = (c: string, t: number) => mix(c, '#FFFFFF', t);

function rng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// One-point perspective. Everything is designed in "back-wall" coordinates and
// pushed toward the viewer by scaling about the vanishing point.
const VP: P = [800, 470];
const BW = { x0: 330, y0: 170, x1: 1270, y1: 690 };
const FLOOR = BW.y1;
const sc = (p: P, s: number): P => [VP[0] + (p[0] - VP[0]) * s, VP[1] + (p[1] - VP[1]) * s];
const sd = (d: number) => 6 / (6 - d); // depth in metres from back wall -> scale

type Faces = { front: string; top?: string; side?: string; bottom?: string; rx?: number; op?: number };
function box3(x0: number, y0: number, x1: number, y1: number, sB: number, sF: number, c: Faces): string {
  const top = c.top ?? light(c.front, 0.18);
  const side = c.side ?? dark(c.front, 0.12);
  const bottom = c.bottom ?? dark(c.front, 0.22);
  const op = c.op !== undefined ? ` fill-opacity="${c.op}"` : '';
  let s = '';
  if (y0 > VP[1]) s += poly([sc([x0, y0], sB), sc([x1, y0], sB), sc([x1, y0], sF), sc([x0, y0], sF)], `fill="${top}"${op}`);
  if (y1 < VP[1]) s += poly([sc([x0, y1], sB), sc([x1, y1], sB), sc([x1, y1], sF), sc([x0, y1], sF)], `fill="${bottom}"${op}`);
  if (x1 < VP[0]) s += poly([sc([x1, y0], sB), sc([x1, y0], sF), sc([x1, y1], sF), sc([x1, y1], sB)], `fill="${side}"${op}`);
  if (x0 > VP[0]) s += poly([sc([x0, y0], sB), sc([x0, y0], sF), sc([x0, y1], sF), sc([x0, y1], sB)], `fill="${side}"${op}`);
  const a = sc([x0, y0], sF);
  const b = sc([x1, y1], sF);
  const rx = c.rx ? ` rx="${f(c.rx * sF)}"` : '';
  s += `<rect x="${f(a[0])}" y="${f(a[1])}" width="${f(b[0] - a[0])}" height="${f(b[1] - a[1])}"${rx} fill="${c.front}"${op}/>`;
  return s;
}
// Soft contact shadow for an object footprint on the floor (back-wall coords).
function shadow(x0: number, x1: number, sB: number, sF: number, op = 0.22, y = FLOOR, grow = 18): string {
  return poly(
    [sc([x0 - grow, y], sB * 0.98), sc([x1 + grow, y], sB * 0.98), sc([x1 + grow, y], sF * 1.03), sc([x0 - grow, y], sF * 1.03)],
    `fill="#2A2016" fill-opacity="${op}" filter="url(#b12)"`,
  );
}
// Rect in back-wall coords placed at depth s.
function rectAt(x0: number, y0: number, x1: number, y1: number, s: number, attrs: string): string {
  const a = sc([x0, y0], s);
  const b = sc([x1, y1], s);
  return `<rect x="${f(a[0])}" y="${f(a[1])}" width="${f(b[0] - a[0])}" height="${f(b[1] - a[1])}" ${attrs}/>`;
}
function glow(cx: number, cy: number, r: number, op: number): string {
  if (op <= 0) return '';
  return `<circle cx="${f(cx)}" cy="${f(cy)}" r="${f(r)}" fill="url(#lampGlow)" opacity="${op}"/>`;
}

let uid = 0;

// Sky, Arabian Sea and a soft Mumbai-style skyline with a curved sea-front.
function skyline(x: number, y: number, w: number, h: number, p: Pal, seed: number, horizon = 0.6, cityFrom = 0.42): string {
  const id = `sk${++uid}`;
  const r = rng(seed);
  const hy = y + h * horizon;
  let s = `<defs>
<clipPath id="${id}c"><rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(h)}"/></clipPath>
<linearGradient id="${id}s" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="0.62" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[2]}"/></linearGradient>
<linearGradient id="${id}w" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.seaTop}"/><stop offset="1" stop-color="${p.seaBot}"/></linearGradient>
</defs><g clip-path="url(#${id}c)">`;
  s += `<rect x="${f(x)}" y="${f(y)}" width="${f(w)}" height="${f(hy - y + 1)}" fill="url(#${id}s)"/>`;
  if (p.sun) {
    const sx = x + w * p.sun.x;
    const sy = y + (hy - y) * p.sun.y;
    s += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${p.sun.r * 6}" fill="${p.sun.glow}" fill-opacity="0.35" filter="url(#b40)"/>`;
    s += `<circle cx="${f(sx)}" cy="${f(sy)}" r="${p.sun.r}" fill="${p.sun.c}"/>`;
  } else {
    const mx = x + w * 0.24;
    const my = y + (hy - y) * 0.26;
    s += `<circle cx="${f(mx)}" cy="${f(my)}" r="11" fill="#F4E8CF" fill-opacity="0.9"/>`;
    for (let i = 0; i < 14; i++) s += `<circle cx="${f(x + r() * w)}" cy="${f(y + r() * (hy - y) * 0.5)}" r="1.4" fill="#fff" fill-opacity="${f(0.3 + r() * 0.4)}"/>`;
  }
  // soft clouds
  for (let i = 0; i < 3; i++) {
    const cx = x + w * (0.15 + r() * 0.7);
    const cy = y + (hy - y) * (0.2 + r() * 0.35);
    s += `<ellipse cx="${f(cx)}" cy="${f(cy)}" rx="${f(90 + r() * 120)}" ry="${f(10 + r() * 8)}" fill="#fff" fill-opacity="${p.night ? 0.06 : 0.28}" filter="url(#b8)"/>`;
  }
  // sea
  s += `<rect x="${f(x)}" y="${f(hy)}" width="${f(w)}" height="${f(y + h - hy)}" fill="url(#${id}w)"/>`;
  if (p.sun && p.sun.y > 0.6) {
    const sx = x + w * p.sun.x;
    s += `<rect x="${f(sx - 40)}" y="${f(hy)}" width="80" height="${f(h * 0.25)}" fill="${p.sun.glow}" fill-opacity="0.45" filter="url(#b12)"/>`;
  }
  for (let i = 0; i < 9; i++) {
    const lx = x + r() * w * 0.6;
    const ly = hy + 6 + r() * (y + h - hy) * 0.7;
    s += `<rect x="${f(lx)}" y="${f(ly)}" width="${f(30 + r() * 70)}" height="1.6" fill="#fff" fill-opacity="${p.night ? 0.12 : 0.3}"/>`;
  }
  // far haze skyline along the horizon
  let bx = x + w * (cityFrom - 0.12);
  while (bx < x + w) {
    const bw = 14 + r() * 26;
    const bh = 10 + r() * 34;
    s += `<rect x="${f(bx)}" y="${f(hy - bh)}" width="${f(bw)}" height="${f(bh + 1)}" fill="${p.cityFar}"/>`;
    bx += bw + 2 + r() * 6;
  }
  // near city on a curved sea-front
  const baseY = hy + (y + h - hy) * 0.5;
  bx = x + w * cityFrom;
  const lit: string[] = [];
  let near = '';
  while (bx < x + w) {
    const bw = 22 + r() * 40;
    const t = (bx - (x + w * cityFrom)) / (w * (1 - cityFrom));
    const bh = (40 + r() * 120 + t * 60) * (h / 600);
    const by = baseY - bh;
    near += `<rect x="${f(bx)}" y="${f(by)}" width="${f(bw)}" height="${f(bh + 40)}" fill="${p.cityNear}"/>`;
    if (!p.night) near += `<rect x="${f(bx)}" y="${f(by)}" width="${f(bw * 0.35)}" height="${f(bh + 40)}" fill="#fff" fill-opacity="0.12"/>`;
    if (p.night) {
      for (let wy = by + 6; wy < baseY - 4; wy += 9) {
        for (let wx = bx + 4; wx < bx + bw - 4; wx += 8) if (r() < 0.22) lit.push(`M${f(wx)} ${f(wy)}h3v3h-3z`);
      }
    }
    bx += bw + 3 + r() * 10;
  }
  if (!p.night) near = `<g fill-opacity="0.95">${near}</g>`;
  s += near;
  if (lit.length) s += `<path d="${lit.join('')}" fill="#F6D9A2" fill-opacity="0.85"/>`;
  // promenade curve (Queen's Necklace) along the sea-front
  const x0 = x + w * (cityFrom - 0.25);
  const y0 = y + h + 4;
  const cx = x + w * (cityFrom - 0.02);
  const cy = baseY + 2;
  const x1 = x + w + 4;
  const y1 = baseY + 4;
  s += `<path d="M${f(x0)} ${f(y0)} Q${f(cx)} ${f(cy)} ${f(x1)} ${f(y1)} L${f(x1)} ${f(y + h + 4)} Z" fill="${mix(p.cityNear, p.leafDark, p.night ? 0.15 : 0.35)}"/>`;
  // low-rise texture below the sea-front
  for (let i = 0; i < 40; i++) {
    const tx = x + w * (cityFrom - 0.05) + r() * w * (1.05 - cityFrom);
    const ty = baseY + 14 + r() * (y + h - baseY);
    s += `<rect x="${f(tx)}" y="${f(ty)}" width="${f(16 + r() * 30)}" height="${f(6 + r() * 8)}" fill="${p.night ? '#F2C77F' : light(p.cityNear, 0.25)}" fill-opacity="${p.night ? 0.25 : 0.35}"/>`;
  }
  s += `<path d="M${f(x0)} ${f(y0)} Q${f(cx)} ${f(cy)} ${f(x1)} ${f(y1)}" fill="none" stroke="${p.night ? '#F2C77F' : light(p.cityNear, 0.45)}" stroke-width="${p.night ? 2.4 : 2}" ${p.night ? 'stroke-dasharray="2 5"' : ''} stroke-opacity="0.9"/>`;
  s += `</g>`;
  return s;
}

// Standard interior: ceiling, side walls, floor, back wall.
function shell(p: Pal, kind: 'wood' | 'tile' | 'carpet'): string {
  const TL: P = [BW.x0, BW.y0];
  const TR: P = [BW.x1, BW.y0];
  const BR: P = [BW.x1, BW.y1];
  const BL: P = [BW.x0, BW.y1];
  const far = 7;
  let s = '';
  s += poly([TL, TR, sc(TR, far), sc(TL, far)], `fill="${p.ceiling}"`);
  s += poly([TL, TR, sc(TR, far), sc(TL, far)], `fill="url(#ceilShade)"`);
  s += poly([TL, BL, sc(BL, far), sc(TL, far)], `fill="${dark(p.wall, 0.07)}"`);
  s += poly([TR, BR, sc(BR, far), sc(TR, far)], `fill="${dark(p.wall, 0.035)}"`);
  s += `<clipPath id="floorClip">${poly([BL, BR, sc(BR, far), sc(BL, far)], '')}</clipPath>`;
  s += poly([BL, BR, sc(BR, far), sc(BL, far)], `fill="url(#floorG)"`);
  s += `<g clip-path="url(#floorClip)" stroke="${p.floorLine}" stroke-opacity="${kind === 'carpet' ? 0.12 : 0.38}" stroke-width="1.3">`;
  const step = kind === 'wood' ? 30 : kind === 'tile' ? 94 : 60;
  for (let x = BW.x0 - step * 40; x <= BW.x1 + step * 40; x += step) {
    const a: P = [x, FLOOR];
    const b = sc(a, far);
    s += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
  }
  if (kind !== 'wood') {
    for (let k = 0, sv = 1; k < 12; k++, sv *= kind === 'tile' ? 1.28 : 1.2) {
      const yy = VP[1] + (FLOOR - VP[1]) * sv;
      s += `<line x1="0" y1="${f(yy)}" x2="${W}" y2="${f(yy)}"/>`;
    }
  } else {
    const r = rng(7);
    for (let k = 0; k < 70; k++) {
      const sv = 1 + r() * 2.2;
      const x = BW.x0 - 200 + Math.floor(r() * 45) * step;
      const a = sc([x, FLOOR], sv);
      const b = sc([x + step, FLOOR], sv);
      s += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
    }
  }
  s += `</g>`;
  s += `<rect x="${BW.x0}" y="${BW.y0}" width="${BW.x1 - BW.x0}" height="${BW.y1 - BW.y0}" fill="${p.wall}"/>`;
  s += `<rect x="${BW.x0}" y="${BW.y0}" width="${BW.x1 - BW.x0}" height="${BW.y1 - BW.y0}" fill="url(#wallShade)"/>`;
  // skirting
  s += `<rect x="${BW.x0}" y="${FLOOR - 9}" width="${BW.x1 - BW.x0}" height="9" fill="${light(p.wall, 0.3)}"/>`;
  // corner edges
  s += `<g stroke="#000" stroke-opacity="0.06" stroke-width="2">`;
  for (const c of [TL, TR, BR, BL]) {
    const e = sc(c, far);
    s += `<line x1="${c[0]}" y1="${c[1]}" x2="${f(e[0])}" y2="${f(e[1])}"/>`;
  }
  s += `</g>`;
  // ceiling downlights
  for (const sv of [1.25, 1.7]) {
    for (const xx of [560, 1040]) {
      const c = sc([xx, BW.y0], sv);
      s += `<ellipse cx="${f(c[0])}" cy="${f(c[1])}" rx="${f(9 * sv)}" ry="${f(3 * sv)}" fill="#FFF8EA" fill-opacity="0.9"/>`;
    }
  }
  return s;
}

function windowFrame(x0: number, y0: number, x1: number, y1: number, p: Pal, mullions: number, frame = '#4A4540'): string {
  let s = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="none" stroke="${frame}" stroke-width="7"/>`;
  for (let i = 1; i < mullions; i++) {
    const x = x0 + ((x1 - x0) * i) / mullions;
    s += `<rect x="${f(x - 2.5)}" y="${y0}" width="5" height="${y1 - y0}" fill="${frame}"/>`;
  }
  // glass sheen
  s += `<polygon points="${pts([[x0 + 20, y0], [x0 + 90, y0], [x0 + 10, y1], [x0, y1], [x0, y0 + 60]])}" fill="#fff" fill-opacity="${p.night ? 0.03 : 0.08}"/>`;
  return s;
}

function lightPool(p: Pal, x0: number, x1: number, shift: number, depth: number): string {
  if (p.pool <= 0) return '';
  return poly(
    [[x0, FLOOR], [x1, FLOOR], sc([x1 + shift, FLOOR], depth), sc([x0 + shift, FLOOR], depth)],
    `fill="${p.poolColor}" fill-opacity="${p.pool}" filter="url(#b20)"`,
  );
}

function sheer(x0: number, x1: number, y0: number, y1: number, p: Pal, op = 0.55): string {
  let s = `<rect x="${x0}" y="${y0}" width="${x1 - x0}" height="${y1 - y0}" fill="${light(p.fabric, 0.4)}" fill-opacity="${op}"/>`;
  for (let x = x0 + 9; x < x1; x += 14) s += `<rect x="${x}" y="${y0}" width="4" height="${y1 - y0}" fill="#000" fill-opacity="0.035"/>`;
  return s;
}

function plant(cx: number, s: number, p: Pal, size = 1, seed = 3): string {
  const r = rng(seed);
  const pot = box3(cx - 34, FLOOR - 80, cx + 34, FLOOR, s * 0.97, s, { front: p.stone, top: dark(p.stone, 0.25) });
  let leaves = '';
  const base = sc([cx, FLOOR - 82], s);
  for (let i = 0; i < 16; i++) {
    const a = -Math.PI / 2 + (r() - 0.5) * 2.2;
    const len = (90 + r() * 170) * size * s;
    const lx = base[0] + Math.cos(a) * len;
    const ly = base[1] + Math.sin(a) * len;
    const rot = (a * 180) / Math.PI;
    leaves += `<line x1="${f(base[0])}" y1="${f(base[1])}" x2="${f(lx)}" y2="${f(ly)}" stroke="${p.leafDark}" stroke-width="${f(2 * s)}"/>`;
    leaves += `<ellipse cx="${f(lx)}" cy="${f(ly)}" rx="${f((30 + r() * 16) * size * s)}" ry="${f((13 + r() * 6) * size * s)}" transform="rotate(${f(rot)} ${f(lx)} ${f(ly)})" fill="${r() < 0.5 ? p.leaf : p.leafDark}"/>`;
  }
  return shadow(cx - 34, cx + 34, s * 0.95, s * 1.02, 0.2) + leaves + pot;
}

function pendant(cx: number, yLamp: number, s: number, p: Pal, kind: 'globe' | 'dome' = 'globe', size = 1): string {
  const c = sc([cx, yLamp], s);
  let out = `<line x1="${f(c[0])}" y1="0" x2="${f(c[0])}" y2="${f(c[1])}" stroke="#3C3631" stroke-width="${f(1.6 * s)}"/>`;
  out += glow(c[0], c[1] + 10 * s, 170 * s * size, p.lamp * 0.9);
  if (kind === 'globe') {
    out += `<circle cx="${f(c[0])}" cy="${f(c[1] + 22 * s * size)}" r="${f(22 * s * size)}" fill="${p.lamp > 0.5 ? '#FFF1D6' : '#F4EFE6'}"/>`;
    out += `<rect x="${f(c[0] - 5 * s)}" y="${f(c[1] - 2)}" width="${f(10 * s)}" height="${f(6 * s)}" fill="${BRASS}"/>`;
  } else {
    const rr = 34 * s * size;
    out += `<path d="M${f(c[0] - rr)} ${f(c[1] + rr * 0.7)} Q${f(c[0] - rr)} ${f(c[1])} ${f(c[0])} ${f(c[1])} Q${f(c[0] + rr)} ${f(c[1])} ${f(c[0] + rr)} ${f(c[1] + rr * 0.7)} Z" fill="${BRASS}"/>`;
    out += `<ellipse cx="${f(c[0])}" cy="${f(c[1] + rr * 0.7)}" rx="${f(rr)}" ry="${f(rr * 0.14)}" fill="${p.lamp > 0.5 ? '#FFE7B8' : BRASS_HI}"/>`;
  }
  return out;
}

function palmTree(x: number, baseY: number, h: number, lean: number, p: Pal): string {
  const top: P = [x + lean, baseY - h];
  const trunk = p.night ? '#3E3A34' : '#8A7862';
  let t = `<path d="M${f(x - 6)} ${f(baseY)} Q${f(x + lean * 0.15)} ${f(baseY - h / 2)} ${f(top[0] - 3)} ${f(top[1])} L${f(top[0] + 3)} ${f(top[1])} Q${f(x + lean * 0.15 + 8)} ${f(baseY - h / 2)} ${f(x + 6)} ${f(baseY)} Z" fill="${trunk}"/>`;
  const leafC = p.night ? '#33463B' : p.leafDark;
  const leafL = p.night ? '#3D5345' : p.leaf;
  const angles = [-170, -145, -120, -95, -70, -45, -18, 8, 200];
  angles.forEach((deg, i) => {
    const a = (deg * Math.PI) / 180;
    const len = 130 + (i % 3) * 20;
    const ex = top[0] + Math.cos(a) * len;
    const ey = top[1] + Math.sin(a) * len * 0.45 + len * 0.55; // droop
    const mx = top[0] + Math.cos(a) * len * 0.55;
    const my = top[1] + Math.sin(a) * len * 0.6 - 8;
    const nx = -(ey - top[1]);
    const ny = ex - top[0];
    const nl = Math.hypot(nx, ny) || 1;
    const wdt = 16;
    t += `<path d="M${f(top[0])} ${f(top[1])} Q${f(mx + (nx / nl) * wdt)} ${f(my + (ny / nl) * wdt)} ${f(ex)} ${f(ey)} Q${f(mx - (nx / nl) * wdt * 0.4)} ${f(my - (ny / nl) * wdt * 0.4)} ${f(top[0])} ${f(top[1])} Z" fill="${i % 2 ? leafL : leafC}"/>`;
  });
  return t;
}

// ---------------------------------------------------------------------------
// Rooms
// ---------------------------------------------------------------------------
function living(p: Pal, seed: number): string {
  let s = shell(p, 'wood');
  s += skyline(430, 210, 740, 480, p, seed, 0.58, 0.4);
  s += windowFrame(430, 210, 1170, 690, p, 3);
  s += lightPool(p, 430, 1170, 260, 2.6);
  s += `<rect x="360" y="186" width="880" height="5" fill="${BRASS}"/>`;
  s += sheer(368, 446, 190, 690, p) + sheer(1154, 1232, 190, 690, p);
  // art on left wall
  const a1 = sc([330, 300], 1.12), a2 = sc([330, 470], 1.12), a3 = sc([330, 470], 1.42), a4 = sc([330, 300], 1.42);
  s += poly([a1, a2, a3, a4], `fill="${p.wood}"`);
  const i1 = sc([330, 312], 1.14), i2 = sc([330, 458], 1.14), i3 = sc([330, 458], 1.4), i4 = sc([330, 312], 1.4);
  s += poly([i1, i2, i3, i4], `fill="${light(p.fabric2, 0.4)}"`);
  s += poly([sc([330, 400], 1.16), sc([330, 458], 1.16), sc([330, 458], 1.38), sc([330, 370], 1.3)], `fill="${p.accent}" fill-opacity="0.7"`);
  // rug
  const r0 = sd(1.0), r1 = sd(3.7);
  s += poly([sc([400, FLOOR], r0), sc([1200, FLOOR], r0), sc([1200, FLOOR], r1), sc([400, FLOOR], r1)], `fill="${p.fabric2}"`);
  s += poly([sc([430, FLOOR], r0 * 1.02), sc([1170, FLOOR], r0 * 1.02), sc([1170, FLOOR], r1 * 0.98), sc([430, FLOOR], r1 * 0.98)], `fill="none" stroke="${light(p.fabric2, 0.45)}" stroke-width="3"`);
  // sofa
  const sB = sd(0.35), sF = sd(1.25);
  const fab = p.fabric;
  s += shadow(470, 1130, sB, sF, 0.28);
  s += box3(490, 548, 1110, 640, sB, sd(0.62), { front: dark(fab, 0.06), top: light(fab, 0.2), rx: 14 });
  for (const [x0, x1] of [[505, 700], [702, 898], [900, 1095]] as [number, number][]) {
    s += rectAt(x0, 560, x1, 645, sd(0.66), `rx="${f(16 * sd(0.66))}" fill="${light(fab, 0.12)}"`);
  }
  s += box3(470, 618, 1130, 680, sB, sF, { front: dark(fab, 0.1), top: light(fab, 0.15), rx: 10 });
  s += `<g stroke="${dark(fab, 0.18)}" stroke-width="2">`;
  for (const x of [690, 910]) {
    const a = sc([x, 618], sd(0.66));
    const b = sc([x, 618], sF);
    s += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
  }
  s += `</g>`;
  s += box3(450, 585, 510, 680, sB, sF, { front: dark(fab, 0.04), top: light(fab, 0.25), side: dark(fab, 0.14), rx: 12 });
  s += box3(1090, 585, 1150, 680, sB, sF, { front: dark(fab, 0.04), top: light(fab, 0.25), side: dark(fab, 0.14), rx: 12 });
  // throw pillows
  s += rectAt(520, 555, 610, 625, sd(0.8), `rx="14" fill="${p.accent}" transform="rotate(-6 ${f(sc([565, 590], sd(0.8))[0])} ${f(sc([565, 590], sd(0.8))[1])})"`);
  s += rectAt(990, 555, 1080, 625, sd(0.8), `rx="14" fill="${light(p.accent, 0.35)}" transform="rotate(5 ${f(sc([1035, 590], sd(0.8))[0])} ${f(sc([1035, 590], sd(0.8))[1])})"`);
  for (const x of [490, 1110]) s += rectAt(x - 6, 680, x + 6, 690, sF, `fill="${dark(p.wood, 0.35)}"`);
  // coffee table (travertine drum)
  const ts = sd(2.35);
  const tc = sc([800, 630], ts);
  const rx = 118 * ts, ry = 22 * ts, th = 52 * ts;
  s += `<ellipse cx="${f(tc[0])}" cy="${f(tc[1] + th + 4)}" rx="${f(rx * 1.08)}" ry="${f(ry * 1.3)}" fill="#2A2016" fill-opacity="0.22" filter="url(#b12)"/>`;
  s += `<path d="M${f(tc[0] - rx)} ${f(tc[1])} L${f(tc[0] - rx)} ${f(tc[1] + th)} A${f(rx)} ${f(ry)} 0 0 0 ${f(tc[0] + rx)} ${f(tc[1] + th)} L${f(tc[0] + rx)} ${f(tc[1])} Z" fill="${dark(p.stone, 0.1)}"/>`;
  s += `<ellipse cx="${f(tc[0])}" cy="${f(tc[1])}" rx="${f(rx)}" ry="${f(ry)}" fill="${light(p.stone, 0.3)}"/>`;
  s += `<rect x="${f(tc[0] - 80)}" y="${f(tc[1] - 22)}" width="110" height="12" rx="2" fill="${NAVY}" fill-opacity="0.85"/><rect x="${f(tc[0] - 74)}" y="${f(tc[1] - 32)}" width="96" height="10" rx="2" fill="${p.fabric2}"/>`;
  s += `<ellipse cx="${f(tc[0] + 70)}" cy="${f(tc[1] - 4)}" rx="34" ry="10" fill="${BRASS}"/>`;
  // arc floor lamp
  const ls = sd(1.5);
  const lb = sc([1230, FLOOR], ls);
  const lt = sc([1230, 300], ls);
  const lh = sc([1060, 380], ls);
  s += `<ellipse cx="${f(lb[0])}" cy="${f(lb[1])}" rx="${f(34 * ls)}" ry="${f(8 * ls)}" fill="${dark(BRASS, 0.3)}"/>`;
  s += `<path d="M${f(lb[0])} ${f(lb[1])} L${f(lt[0])} ${f(lt[1] + 60)} Q${f(lt[0])} ${f(lt[1] - 20)} ${f(lh[0])} ${f(lh[1] - 40)}" fill="none" stroke="${BRASS}" stroke-width="${f(4 * ls)}"/>`;
  s += glow(lh[0], lh[1], 260, p.lamp);
  s += `<path d="M${f(lh[0] - 44)} ${f(lh[1])} Q${f(lh[0] - 40)} ${f(lh[1] - 48)} ${f(lh[0])} ${f(lh[1] - 48)} Q${f(lh[0] + 40)} ${f(lh[1] - 48)} ${f(lh[0] + 44)} ${f(lh[1])} Z" fill="${BRASS}"/>`;
  s += `<ellipse cx="${f(lh[0])}" cy="${f(lh[1])}" rx="44" ry="6" fill="${p.lamp > 0.3 ? '#FFE9BF' : BRASS_HI}"/>`;
  // plant
  s += plant(400, sd(1.9), p, 0.82, seed);
  return s;
}

function bedroom(p: Pal, seed: number, variant: 1 | 2): string {
  let s = shell(p, 'wood');
  // window on the right
  s += skyline(1050, 225, 190, 420, p, seed, 0.62, 0.1);
  s += windowFrame(1050, 225, 1240, 645, p, 2);
  s += `<rect x="1040" y="645" width="210" height="10" fill="${light(p.wall, 0.4)}"/>`;
  s += lightPool(p, 1050, 1240, -200, 2.2);
  const curtain = variant === 1 ? mix(p.fabric2, p.accent, 0.25) : light(p.fabric2, 0.15);
  s += `<rect x="1012" y="200" width="44" height="490" fill="${curtain}"/><rect x="1234" y="200" width="36" height="490" fill="${curtain}"/>`;
  for (const x of [1022, 1036, 1246, 1258]) s += `<rect x="${x}" y="200" width="3" height="490" fill="#000" fill-opacity="0.05"/>`;
  s += `<rect x="1004" y="196" width="266" height="4" fill="${BRASS}"/>`;
  // headboard wall panel
  if (variant === 1) {
    s += `<rect x="410" y="250" width="560" height="440" fill="${dark(p.wall, 0.05)}"/>`;
  } else {
    s += `<rect x="410" y="250" width="560" height="440" fill="${p.wood}" fill-opacity="0.85"/>`;
    for (let x = 418; x < 970; x += 16) s += `<rect x="${x}" y="250" width="3" height="440" fill="#000" fill-opacity="0.09"/>`;
  }
  // art above headboard
  if (variant === 1) {
    s += `<rect x="560" y="300" width="260" height="120" fill="${p.wood}"/><rect x="568" y="308" width="244" height="104" fill="${light(p.fabric, 0.5)}"/>`;
    s += `<path d="M568 412 Q640 340 720 380 T812 360 V412 Z" fill="${p.accent}" fill-opacity="0.55"/>`;
  } else {
    s += `<circle cx="690" cy="350" r="52" fill="${light(p.fabric, 0.4)}" stroke="${BRASS}" stroke-width="5"/>`;
  }
  // side tables + lamps
  for (const x of [440, 940]) {
    const ss = sd(0.1), sf = sd(0.55);
    s += shadow(x - 50, x + 50, ss, sf, 0.18);
    s += box3(x - 50, 590, x + 50, 690, ss, sf, { front: p.wood, top: light(p.wood, 0.25) });
    s += rectAt(x - 44, 612, x + 44, 614, sf, `fill="${dark(p.wood, 0.3)}"`);
    const b = sc([x + 10, 590], sd(0.3));
    s += `<rect x="${f(b[0] - 14)}" y="${f(b[1] - 26)}" width="28" height="26" rx="4" fill="${p.stone}"/>`;
  }
  s += pendant(440, 440, sd(0.3), p, variant === 1 ? 'globe' : 'dome');
  s += pendant(940, 440, sd(0.3), p, variant === 1 ? 'globe' : 'dome');
  // rug
  s += poly([sc([360, FLOOR], sd(1.2)), sc([1020, FLOOR], sd(1.2)), sc([1020, FLOOR], sd(3.8)), sc([360, FLOOR], sd(3.8))], `fill="${p.fabric2}" fill-opacity="0.9"`);
  // bed
  const bB = sd(0.08), bF = sd(2.5);
  s += shadow(500, 880, bB, bF, 0.3);
  const hb = variant === 1 ? mix(p.fabric2, p.accent, 0.18) : dark(p.fabric, 0.08);
  s += box3(490, 420, 890, 690, 1.0, sd(0.12), { front: hb, top: light(hb, 0.2), rx: variant === 1 ? 18 : 4 });
  if (variant === 1) for (let x = 530; x < 880; x += 40) s += rectAt(x, 430, x + 2, 680, sd(0.12), `fill="#000" fill-opacity="0.06"`);
  s += box3(500, 628, 880, 676, bB, bF, { front: variant === 1 ? mix(p.fabric2, p.wood, 0.25) : dark(p.wood, 0.02), top: p.wood });
  s += rectAt(500, 676, 880, 690, bF, `fill="#2A2016" fill-opacity="0.25"`);
  s += box3(505, 585, 875, 628, bB, sd(2.45), { front: '#F7F3EC', top: '#FBF8F3', side: '#E9E3D8' });
  // pillows
  for (const [x0, x1] of [[520, 690], [690, 860]] as [number, number][]) {
    s += rectAt(x0 + 4, 540, x1 - 4, 590, sd(0.35), `rx="${f(18 * sd(0.35))}" fill="#FFFFFF"`);
    s += rectAt(x0 + 4, 586, x1 - 4, 590, sd(0.35), `fill="#000" fill-opacity="0.05"`);
  }
  s += rectAt(600, 562, 780, 600, sd(0.55), `rx="12" fill="${p.accent}" fill-opacity="0.85"`);
  // duvet + throw
  const duvet = variant === 1 ? light(p.fabric, 0.35) : light(p.fabric2, 0.35);
  s += poly([sc([505, 584], sd(0.95)), sc([875, 584], sd(0.95)), sc([875, 584], sd(2.47)), sc([505, 584], sd(2.47))], `fill="${duvet}"`);
  s += poly([sc([505, 584], sd(1.85)), sc([875, 584], sd(1.85)), sc([875, 584], sd(2.3)), sc([505, 584], sd(2.3))], `fill="${variant === 1 ? NAVY : p.accent}" fill-opacity="${variant === 1 ? 0.75 : 0.7}"`);
  s += rectAt(505, 584, 875, 628, sd(2.47), `fill="${dark(duvet, 0.06)}"`);
  s += rectAt(505, 584, 875, 610, sd(2.3) * 1.0001, `fill="none"`);
  // bench at the foot (variant 1) or plant (variant 2)
  if (variant === 2) s += plant(340, sd(1.4), p, 0.85, seed + 1);
  return s;
}

function kitchen(p: Pal, seed: number): string {
  let s = shell(p, 'tile');
  // backsplash + window over sink
  s += `<rect x="330" y="390" width="940" height="150" fill="${light(p.stone, 0.35)}"/>`;
  s += skyline(670, 235, 260, 260, p, seed, 0.6, 0.15);
  s += windowFrame(670, 235, 930, 495, p, 2);
  s += `<g fill="#000" fill-opacity="0.035">`;
  for (let y = 412; y < 540; y += 24) s += `<rect x="330" y="${y}" width="340" height="1.5"/><rect x="930" y="${y}" width="340" height="1.5"/>`;
  s += `</g>`;
  const cab = p.night ? mix(NAVY, p.wall, 0.35) : mix(p.wall, p.accent, 0.22);
  // upper cabinets
  s += box3(330, 185, 640, 380, 1.0, sd(0.35), { front: light(cab, 0.12), bottom: dark(cab, 0.2) });
  s += box3(960, 185, 1270, 380, 1.0, sd(0.35), { front: light(cab, 0.12), bottom: dark(cab, 0.2) });
  for (const x of [433, 537, 1063, 1167]) s += rectAt(x - 1, 185, x + 1, 380, sd(0.35), `fill="#000" fill-opacity="0.12"`);
  // under-cabinet light
  s += `<rect x="330" y="${f(sc([0, 380], sd(0.35))[1])}" width="0" height="0"/>`;
  s += poly([[330, 392], [640, 392], [640, 470], [330, 470]], `fill="#FFF3DA" fill-opacity="${0.15 + p.lamp * 0.2}" filter="url(#b20)"`);
  s += poly([[960, 392], [1270, 392], [1270, 470], [960, 470]], `fill="#FFF3DA" fill-opacity="${0.15 + p.lamp * 0.2}" filter="url(#b20)"`);
  // hood
  s += box3(1040, 260, 1190, 330, 1.0, sd(0.45), { front: p.stone, bottom: dark(p.stone, 0.3) });
  // base cabinets + counter
  s += box3(330, 548, 1270, 690, 1.0, sd(0.6), { front: cab, top: dark(cab, 0.1) });
  for (let x = 330 + 117.5; x < 1270; x += 117.5) s += rectAt(x - 1, 560, x + 1, 690, sd(0.6), `fill="#000" fill-opacity="0.12"`);
  for (let x = 330 + 58; x < 1270; x += 117.5) s += rectAt(x - 14, 568, x + 14, 572, sd(0.6), `fill="${BRASS}"`);
  s += box3(325, 532, 1275, 550, 1.0, sd(0.64), { front: light(p.stone, 0.2), top: light(p.stone, 0.45) });
  // hob + sink + faucet
  s += poly([sc([1040, 532], sd(0.12)), sc([1190, 532], sd(0.12)), sc([1190, 532], sd(0.5)), sc([1040, 532], sd(0.5))], `fill="#2A2A2C"`);
  s += poly([sc([700, 532], sd(0.12)), sc([900, 532], sd(0.12)), sc([900, 532], sd(0.48)), sc([700, 532], sd(0.48))], `fill="${dark(p.stone, 0.18)}"`);
  const fb = sc([800, 532], sd(0.08));
  s += `<path d="M${f(fb[0])} ${f(fb[1])} V${f(fb[1] - 70)} Q${f(fb[0])} ${f(fb[1] - 96)} ${f(fb[0] + 30)} ${f(fb[1] - 92)} V${f(fb[1] - 74)}" fill="none" stroke="${BRASS}" stroke-width="5"/>`;
  // island
  const iB = sd(1.9), iF = sd(2.75);
  s += shadow(450, 1150, iB, iF, 0.28);
  const isl = p.wood;
  s += box3(460, 560, 1140, 690, iB, iF, { front: isl, top: light(isl, 0.2) });
  const fa = sc([460, 575], iF), fbb = sc([1140, 690], iF);
  s += `<g fill="#000" fill-opacity="0.08">`;
  for (let x = fa[0] + 10; x < fbb[0]; x += 18) s += `<rect x="${f(x)}" y="${f(fa[1])}" width="4" height="${f(fbb[1] - fa[1])}"/>`;
  s += `</g>`;
  s += box3(440, 543, 1160, 562, sd(1.85), sd(2.8), { front: light(p.stone, 0.25), top: light(p.stone, 0.5) });
  // island props
  const v = sc([640, 543], sd(2.2));
  s += `<ellipse cx="${f(v[0])}" cy="${f(v[1] - 6)}" rx="46" ry="12" fill="${p.stone}"/><circle cx="${f(v[0] - 12)}" cy="${f(v[1] - 14)}" r="11" fill="#E7C36A"/><circle cx="${f(v[0] + 10)}" cy="${f(v[1] - 16)}" r="11" fill="#E2B85A"/>`;
  const vs = sc([960, 543], sd(2.2));
  s += `<rect x="${f(vs[0] - 14)}" y="${f(vs[1] - 60)}" width="28" height="60" rx="12" fill="${light(p.stone, 0.4)}"/><path d="M${f(vs[0])} ${f(vs[1] - 58)} q-30 -60 -14 -110 M${f(vs[0])} ${f(vs[1] - 58)} q24 -40 30 -90" stroke="${p.leafDark}" stroke-width="2.5" fill="none"/>`;
  // stools
  for (const x of [600, 800, 1000]) {
    const ss = sd(3.0);
    const seat = sc([x, 575], ss);
    const foot = sc([x, FLOOR], ss);
    s += `<ellipse cx="${f(seat[0])}" cy="${f(foot[1])}" rx="${f(40 * ss)}" ry="${f(8 * ss)}" fill="#2A2016" fill-opacity="0.2" filter="url(#b8)"/>`;
    s += `<g stroke="${BRASS}" stroke-width="${f(3 * ss)}"><line x1="${f(seat[0] - 26 * ss)}" y1="${f(seat[1])}" x2="${f(seat[0] - 34 * ss)}" y2="${f(foot[1])}"/><line x1="${f(seat[0] + 26 * ss)}" y1="${f(seat[1])}" x2="${f(seat[0] + 34 * ss)}" y2="${f(foot[1])}"/><line x1="${f(seat[0] - 30 * ss)}" y1="${f(seat[1] + 70 * ss)}" x2="${f(seat[0] + 30 * ss)}" y2="${f(seat[1] + 70 * ss)}"/></g>`;
    s += `<rect x="${f(seat[0] - 40 * ss)}" y="${f(seat[1] - 12 * ss)}" width="${f(80 * ss)}" height="${f(16 * ss)}" rx="${f(8 * ss)}" fill="${p.night ? p.fabric2 : NAVY}"/>`;
  }
  // pendants over island
  for (const x of [620, 800, 980]) s += pendant(x, 380, sd(2.3), p, 'globe', 0.9);
  return s;
}

function bathroom(p: Pal, seed: number): string {
  let s = shell(p, 'tile');
  const tile = light(p.stone, 0.25);
  s += `<rect x="330" y="170" width="940" height="520" fill="${tile}"/>`;
  s += `<g fill="#000" fill-opacity="0.05">`;
  for (let x = 330 + 104; x < 1270; x += 104) s += `<rect x="${x}" y="170" width="1.5" height="520"/>`;
  for (let y = 170 + 130; y < 690; y += 130) s += `<rect x="330" y="${y}" width="940" height="1.5"/>`;
  s += `</g>`;
  // clerestory window in shower
  s += skyline(1030, 215, 210, 110, p, seed, 0.62, 0.1);
  s += windowFrame(1030, 215, 1240, 325, p, 1, light(p.stone, 0.1));
  // shower head + niche
  s += `<rect x="1110" y="340" width="6" height="60" fill="${BRASS}"/><rect x="1080" y="398" width="66" height="8" rx="3" fill="${BRASS}"/>`;
  s += `<rect x="1150" y="470" width="90" height="70" fill="${dark(tile, 0.08)}"/><rect x="1166" y="496" width="16" height="44" rx="4" fill="${p.fabric}"/><rect x="1190" y="506" width="16" height="34" rx="4" fill="${p.accent}" fill-opacity="0.7"/>`;
  // arched mirror + sconces
  s += `<path d="M500 520 V350 A130 130 0 0 1 760 350 V520 Z" fill="${BRASS}"/>`;
  s += `<path d="M508 512 V350 A122 122 0 0 1 752 350 V512 Z" fill="${p.night ? '#9AA6B2' : '#DDE5E8'}"/>`;
  s += `<path d="M560 512 V330 A80 100 0 0 1 600 255 L540 512 Z" fill="#fff" fill-opacity="0.25"/>`;
  for (const x of [455, 805]) {
    s += glow(x, 380, 150, Math.max(p.lamp, 0.25));
    s += `<rect x="${x - 4}" y="340" width="8" height="10" fill="${BRASS}"/><rect x="${x - 11}" y="350" width="22" height="56" rx="11" fill="#FFF6E6"/>`;
  }
  // floating vanity
  const vB = 1.0, vF = sd(0.55);
  s += poly([sc([400, FLOOR], 1.0), sc([860, FLOOR], 1.0), sc([860, FLOOR], vF), sc([400, FLOOR], vF)], `fill="#2A2016" fill-opacity="0.12" filter="url(#b20)"`);
  s += box3(400, 568, 860, 640, vB, vF, { front: p.wood, bottom: dark(p.wood, 0.3) });
  s += rectAt(400, 603, 860, 605, vF, `fill="#000" fill-opacity="0.15"`);
  s += box3(392, 556, 868, 570, vB, sd(0.58), { front: light(p.stone, 0.4), top: light(p.stone, 0.55) });
  const bs = sc([630, 556], sd(0.3));
  s += `<path d="M${f(bs[0] - 70)} ${f(bs[1] - 30)} Q${f(bs[0] - 70)} ${f(bs[1])} ${f(bs[0])} ${f(bs[1])} Q${f(bs[0] + 70)} ${f(bs[1])} ${f(bs[0] + 70)} ${f(bs[1] - 30)} Z" fill="#FBFAF7"/><ellipse cx="${f(bs[0])}" cy="${f(bs[1] - 30)}" rx="70" ry="9" fill="${dark(p.stone, 0.05)}"/>`;
  s += `<path d="M630 500 V470 H${f(bs[0] + 4)}" fill="none" stroke="${BRASS}" stroke-width="5"/>`;
  const tw = sc([470, 556], sd(0.3));
  s += `<rect x="${f(tw[0] - 30)}" y="${f(tw[1] - 22)}" width="60" height="22" rx="4" fill="${p.fabric}"/><rect x="${f(tw[0] - 26)}" y="${f(tw[1] - 36)}" width="52" height="14" rx="4" fill="${p.accent}" fill-opacity="0.6"/>`;
  // shower glass panel (plane x=960 from wall toward viewer)
  const gF = sd(1.7);
  const g = [sc([960, 200], 1.0), sc([960, FLOOR], 1.0), sc([960, FLOOR], gF), sc([960, 200], gF)];
  s += poly(g, `fill="${p.glass}" fill-opacity="0.28"`);
  s += poly([sc([960, 260], 1.15), sc([960, 300], 1.15), sc([960, 640], 1.55), sc([960, 600], 1.55)], `fill="#fff" fill-opacity="0.18"`);
  s += `<line x1="${f(g[0]![0]!)}" y1="${f(g[0]![1]!)}" x2="${f(g[3]![0]!)}" y2="${f(g[3]![1]!)}" stroke="${BRASS}" stroke-width="4"/>`;
  s += `<line x1="${f(g[2]![0]!)}" y1="${f(g[2]![1]!)}" x2="${f(g[3]![0]!)}" y2="${f(g[3]![1]!)}" stroke="${BRASS}" stroke-width="4"/>`;
  // towel ladder on left wall + stool + plant
  const l0 = sc([330, 330], 1.35), l1 = sc([330, FLOOR], 1.35), l2 = sc([330, 330], 1.6), l3 = sc([330, FLOOR], 1.6);
  s += `<g stroke="${BRASS}" stroke-width="4"><line x1="${f(l0[0] + 14)}" y1="${f(l0[1])}" x2="${f(l1[0] + 30)}" y2="${f(l1[1])}"/><line x1="${f(l2[0] + 14)}" y1="${f(l2[1])}" x2="${f(l3[0] + 30)}" y2="${f(l3[1])}"/></g>`;
  const t0 = sc([330, 430], 1.35), t1 = sc([330, 430], 1.6);
  s += poly([[t0[0] + 18, t0[1]], [t1[0] + 18, t1[1]], [t1[0] + 22, t1[1] + 170], [t0[0] + 22, t0[1] + 150]], `fill="${p.fabric}"`);
  s += plant(1150, sd(2.2), p, 0.55, seed + 2);
  return s;
}

function balcony(p: Pal, seed: number): string {
  let s = skyline(0, 0, W, FLOOR, p, seed, 0.66, 0.5);
  const far = 7;
  const TL: P = [BW.x0, BW.y0];
  const BL: P = [BW.x0, BW.y1];
  // soffit (wood slats)
  s += poly([[BW.x0, BW.y0], [W + 400, BW.y0], sc([W + 400, BW.y0], far), sc(TL, far)], `fill="${dark(p.wood, 0.05)}"`);
  s += `<g stroke="#000" stroke-opacity="0.1" stroke-width="2">`;
  for (let k = 0, sv = 1.08; k < 10; k++, sv *= 1.18) {
    const a = sc([BW.x0, BW.y0], sv);
    s += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${W}" y2="${f(a[1])}"/>`;
  }
  s += `</g>`;
  s += `<rect x="${BW.x0}" y="${BW.y0 - 4}" width="${W}" height="16" fill="${p.wall}"/>`;
  // floor deck
  s += `<clipPath id="floorClip">${poly([[-2000, FLOOR], [W + 2000, FLOOR], [W + 2000, H], [-2000, H]], '')}</clipPath>`;
  s += `<rect x="0" y="${FLOOR}" width="${W}" height="${H - FLOOR}" fill="url(#floorG)"/>`;
  s += `<g clip-path="url(#floorClip)" stroke="${p.floorLine}" stroke-opacity="0.4" stroke-width="1.3">`;
  for (let x = -1200; x <= 2800; x += 36) {
    const b = sc([x, FLOOR], far);
    s += `<line x1="${x}" y1="${FLOOR}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
  }
  s += `</g>`;
  // left wall
  s += poly([TL, BL, sc(BL, far), sc(TL, far)], `fill="${dark(p.wall, 0.04)}"`);
  s += poly([TL, BL, sc(BL, far), sc(TL, far)], `fill="url(#sideShade)"`);
  // wall sconce
  const wsc = sc([330, 380], 1.5);
  s += glow(wsc[0] + 10, wsc[1], 160, p.lamp);
  s += `<rect x="${f(wsc[0] + 4)}" y="${f(wsc[1] - 26)}" width="16" height="52" rx="6" fill="${BRASS}"/>`;
  // railing: glass with brass cap
  s += `<rect x="${BW.x0}" y="540" width="${W - BW.x0}" height="150" fill="${p.glass}" fill-opacity="0.22"/>`;
  s += `<rect x="${BW.x0}" y="536" width="${W - BW.x0}" height="7" fill="${BRASS}"/>`;
  for (let x = BW.x0 + 200; x < W; x += 210) s += `<rect x="${x}" y="540" width="3" height="150" fill="#fff" fill-opacity="0.35"/>`;
  s += `<rect x="${BW.x0}" y="${FLOOR - 4}" width="${W}" height="6" fill="${dark(p.wood, 0.2)}" fill-opacity="0.6"/>`;
  // planters along left wall
  for (const [d, sz] of [[0.6, 0.8], [1.6, 1.0]] as [number, number][]) s += plant(420, sd(d), p, sz, seed + d * 10);
  // lounge chairs + round table
  const chair = (cx: number, d0: number, d1: number) => {
    const b0 = sd(d0), b1 = sd(d1);
    let c = shadow(cx - 110, cx + 110, b0, b1, 0.26);
    c += box3(cx - 100, 470, cx + 100, 600, b0, sd(d0 + 0.15), { front: p.wood, top: light(p.wood, 0.2) });
    c += rectAt(cx - 88, 480, cx + 88, 610, sd(d0 + 0.2), `rx="16" fill="${p.fabric}"`);
    c += box3(cx - 96, 604, cx + 96, 640, b0, b1, { front: dark(p.fabric, 0.06), top: light(p.fabric, 0.2), rx: 8 });
    c += box3(cx - 108, 588, cx - 94, 640, b0, b1, { front: p.wood, top: light(p.wood, 0.2), side: dark(p.wood, 0.1) });
    c += box3(cx + 94, 588, cx + 108, 640, b0, b1, { front: p.wood, top: light(p.wood, 0.2), side: dark(p.wood, 0.1) });
    for (const x of [cx - 100, cx + 100]) c += rectAt(x - 5, 640, x + 5, 690, b1, `fill="${dark(p.wood, 0.25)}"`);
    c += rectAt(cx - 50, 560, cx + 30, 605, sd(d0 + 0.35), `rx="12" fill="${p.accent}" fill-opacity="0.85"`);
    return c;
  };
  s += chair(650, 1.2, 1.9);
  s += chair(1150, 1.2, 1.9);
  const ts = sd(1.7);
  const tc = sc([900, 610], ts);
  s += `<ellipse cx="${f(tc[0])}" cy="${f(sc([900, FLOOR], ts)[1])}" rx="${f(60 * ts)}" ry="${f(12 * ts)}" fill="#2A2016" fill-opacity="0.2" filter="url(#b8)"/>`;
  s += `<rect x="${f(tc[0] - 4 * ts)}" y="${f(tc[1])}" width="${f(8 * ts)}" height="${f(80 * ts)}" fill="${BRASS}"/>`;
  s += `<ellipse cx="${f(tc[0])}" cy="${f(tc[1])}" rx="${f(56 * ts)}" ry="${f(12 * ts)}" fill="${light(p.stone, 0.3)}"/>`;
  s += `<rect x="${f(tc[0] - 10)}" y="${f(tc[1] - 36)}" width="16" height="32" rx="4" fill="#fff" fill-opacity="0.7"/><rect x="${f(tc[0] + 14)}" y="${f(tc[1] - 22)}" width="22" height="18" rx="3" fill="${p.fabric2}"/>`;
  s += plant(1420, sd(3.0), p, 0.9, seed + 7);
  return s;
}

function view(p: Pal, seed: number): string {
  const ox0 = 150, oy0 = 100, ox1 = 1450, oy1 = 860;
  let s = `<rect width="${W}" height="${H}" fill="${p.wall}"/><rect width="${W}" height="${H}" fill="url(#wallShade)"/>`;
  s += skyline(ox0, oy0, ox1 - ox0, oy1 - oy0, p, seed, 0.6, 0.38);
  // reveals (deep window opening)
  const k = 1.06;
  const o = (q: P) => sc(q, k);
  const g = { a: [ox0, oy0] as P, b: [ox1, oy0] as P, c: [ox1, oy1] as P, d: [ox0, oy1] as P };
  s += poly([o(g.a), o(g.b), g.b, g.a], `fill="${dark(p.wall, 0.12)}"`);
  s += poly([o(g.a), o(g.d), g.d, g.a], `fill="${dark(p.wall, 0.08)}"`);
  s += poly([o(g.b), o(g.c), g.c, g.b], `fill="${dark(p.wall, 0.03)}"`);
  s += poly([o(g.d), o(g.c), g.c, g.d], `fill="${light(p.stone, 0.3)}"`);
  // frame
  s += `<rect x="${ox0}" y="${oy0}" width="${ox1 - ox0}" height="${oy1 - oy0}" fill="none" stroke="#3F3A35" stroke-width="10"/>`;
  s += `<rect x="${(ox0 + ox1) / 2 - 4}" y="${oy0}" width="8" height="${oy1 - oy0}" fill="#3F3A35"/>`;
  s += `<polygon points="${pts([[ox0 + 40, oy0], [ox0 + 150, oy0], [ox0 + 20, oy1], [ox0, oy1], [ox0, oy0 + 120]])}" fill="#fff" fill-opacity="${p.night ? 0.03 : 0.07}"/>`;
  // sill with objects
  const sl = o([ox0, oy1]);
  const sr = o([ox1, oy1]);
  s += `<rect x="${f(sl[0] - 20)}" y="${f(sr[1])}" width="${f(sr[0] - sl[0] + 40)}" height="22" fill="${light(p.stone, 0.15)}"/>`;
  s += `<rect x="${f(sl[0] - 20)}" y="${f(sr[1] + 22)}" width="${f(sr[0] - sl[0] + 40)}" height="14" fill="#2A2016" fill-opacity="0.12" filter="url(#b8)"/>`;
  s += `<rect x="1180" y="${f(sr[1] - 70)}" width="44" height="70" rx="18" fill="${light(p.stone, 0.5)}"/>`;
  s += `<path d="M1202 ${f(sr[1] - 68)} q-40 -80 -20 -160 M1202 ${f(sr[1] - 68)} q30 -60 44 -130 M1202 ${f(sr[1] - 68)} q4 -70 -2 -120" stroke="${p.leafDark}" stroke-width="3" fill="none"/>`;
  s += `<rect x="1250" y="${f(sr[1] - 20)}" width="110" height="10" rx="2" fill="${NAVY}" fill-opacity="0.85"/><rect x="1258" y="${f(sr[1] - 32)}" width="96" height="12" rx="2" fill="${p.fabric2}"/>`;
  // sheers
  s += sheer(40, 230, 60, H, p, 0.7);
  s += `<rect x="30" y="52" width="1540" height="6" fill="${BRASS}"/>`;
  s += glow(1450, 300, 300, p.lamp * 0.5);
  return s;
}

function building(p: Pal, seed: number): string {
  const r = rng(seed);
  let s = `<linearGradient id="bsky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="0.7" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[2]}"/></linearGradient>`;
  s += `<rect width="${W}" height="${H}" fill="url(#bsky)"/>`;
  if (p.sun) s += `<circle cx="${f(W * (p.sun.x > 0.5 ? 0.82 : 0.18))}" cy="${f(p.sun.y > 0.6 ? 760 : 220)}" r="${p.sun.r * 6}" fill="${p.sun.glow}" fill-opacity="0.35" filter="url(#b40)"/><circle cx="${f(W * (p.sun.x > 0.5 ? 0.82 : 0.18))}" cy="${f(p.sun.y > 0.6 ? 760 : 220)}" r="${p.sun.r}" fill="${p.sun.c}"/>`;
  for (let i = 0; i < 3; i++) s += `<ellipse cx="${f(200 + r() * 1200)}" cy="${f(120 + r() * 260)}" rx="${f(120 + r() * 120)}" ry="12" fill="#fff" fill-opacity="${p.night ? 0.06 : 0.3}" filter="url(#b8)"/>`;
  // distant city
  let bx = 0;
  while (bx < W) {
    const bw = 30 + r() * 60;
    const bh = 60 + r() * 160;
    s += `<rect x="${f(bx)}" y="${f(930 - bh)}" width="${f(bw)}" height="${f(bh)}" fill="${p.cityFar}" fill-opacity="0.85"/>`;
    bx += bw + 4 + r() * 20;
  }
  // tower helper
  const tower = (x0: number, x1: number, top: number, depth: number, haze: number, floorH: number) => {
    const body = mix(p.night ? '#C9C2B6' : '#F2EEE7', p.cityFar, haze);
    const glassC = mix(p.night ? '#24384F' : mix(p.sky[1], '#7F95A8', 0.4), p.cityFar, haze);
    let t = '';
    // side face
    t += `<polygon points="${pts([[x1, top], [x1 + depth, top + 14], [x1 + depth, 930], [x1, 930]])}" fill="${dark(body, 0.14)}"/>`;
    t += `<rect x="${x0}" y="${top}" width="${x1 - x0}" height="${930 - top}" fill="${glassC}"/>`;
    // glass reflection
    if (!p.night) t += `<polygon points="${pts([[x0, top], [x0 + (x1 - x0) * 0.45, top], [x0, top + (930 - top) * 0.6]])}" fill="#fff" fill-opacity="0.12"/>`;
    const lit: string[] = [];
    let i = 0;
    for (let y = top + floorH; y < 900; y += floorH, i++) {
      // slab
      t += `<rect x="${x0 - 8}" y="${f(y)}" width="${x1 - x0 + 16}" height="${f(floorH * 0.16)}" fill="${body}"/>`;
      t += `<rect x="${x0 - 8}" y="${f(y + floorH * 0.16)}" width="${x1 - x0 + 16}" height="2" fill="#000" fill-opacity="0.1"/>`;
      t += `<polygon points="${pts([[x1 + 8, y], [x1 + depth, y + 14 * (1 - (y - top) / (930 - top)) + 0], [x1 + depth, y + floorH * 0.16], [x1 + 8, y + floorH * 0.16]])}" fill="${dark(body, 0.08)}"/>`;
      // staggered balcony glass
      const bx0 = i % 2 === 0 ? x0 - 8 : x0 + (x1 - x0) * 0.45;
      const bx1 = i % 2 === 0 ? x0 + (x1 - x0) * 0.55 : x1 + 8;
      t += `<rect x="${f(bx0)}" y="${f(y - floorH * 0.34)}" width="${f(bx1 - bx0)}" height="${f(floorH * 0.34)}" fill="#fff" fill-opacity="${p.night ? 0.08 : 0.22}"/>`;
      t += `<rect x="${f(bx0)}" y="${f(y - floorH * 0.34)}" width="${f(bx1 - bx0)}" height="1.6" fill="${haze > 0.3 ? body : BRASS_HI}" fill-opacity="0.8"/>`;
      if (p.night) {
        for (let wx = x0 + 6; wx < x1 - 20; wx += (x1 - x0) / 6) if (r() < 0.45) lit.push(`M${f(wx)} ${f(y - floorH * 0.82)}h${f((x1 - x0) / 6 - 8)}v${f(floorH * 0.62)}h-${f((x1 - x0) / 6 - 8)}z`);
      }
    }
    if (lit.length) t += `<path d="${lit.join('')}" fill="#F3D39A" fill-opacity="${0.75 - haze * 0.5}"/>`;
    // vertical fins
    for (const fx of [x0, x0 + (x1 - x0) / 3, x0 + (2 * (x1 - x0)) / 3, x1 - 6]) t += `<rect x="${f(fx)}" y="${top}" width="6" height="${930 - top}" fill="${body}" fill-opacity="0.9"/>`;
    // crown
    t += `<rect x="${x0 - 10}" y="${top - 26}" width="${x1 - x0 + 20}" height="26" fill="${body}"/><rect x="${x0 + 30}" y="${top - 70}" width="${(x1 - x0) * 0.4}" height="44" fill="${dark(body, 0.05)}"/>`;
    return t;
  };
  s += tower(220, 470, 330, 60, 0.45, 40);
  s += tower(1130, 1340, 420, 50, 0.35, 40);
  s += tower(600, 1000, 110, 110, 0, 48);
  // podium + lobby
  s += `<rect x="440" y="880" width="760" height="70" fill="${p.night ? '#BDB5A8' : p.stone}"/>`;
  s += `<rect x="640" y="895" width="320" height="55" fill="${p.night ? '#F2D49C' : mix(p.glass, '#8A9AA8', 0.4)}" fill-opacity="${p.night ? 0.9 : 0.8}"/>`;
  s += `<rect x="600" y="878" width="400" height="12" fill="${p.wood}"/>`;
  s += glow(800, 920, 260, p.lamp * 0.6);
  // ground + hedge
  s += `<rect x="0" y="950" width="${W}" height="${H - 950}" fill="${dark(p.stone, 0.15)}"/>`;
  s += `<rect x="0" y="950" width="${W}" height="10" fill="${light(p.stone, 0.2)}"/>`;
  s += `<rect x="0" y="930" width="${W}" height="24" rx="12" fill="${p.leafDark}"/>`;
  // palms
  const palm = (x: number, h: number, lean: number) => palmTree(x, 965, h, lean, p);
  s += palm(380, 330, -20) + palm(1220, 360, 24) + palm(1420, 270, 10);
  return s;
}

function amenity(p: Pal, seed: number): string {
  const r = rng(seed);
  let s = `<linearGradient id="asky" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.sky[0]}"/><stop offset="0.7" stop-color="${p.sky[1]}"/><stop offset="1" stop-color="${p.sky[2]}"/></linearGradient>`;
  s += `<rect width="${W}" height="${FLOOR}" fill="url(#asky)"/>`;
  if (p.sun) s += `<circle cx="${f(W * p.sun.x)}" cy="${f(p.sun.y > 0.6 ? 380 : 160)}" r="${p.sun.r * 6}" fill="${p.sun.glow}" fill-opacity="0.35" filter="url(#b40)"/><circle cx="${f(W * p.sun.x)}" cy="${f(p.sun.y > 0.6 ? 380 : 160)}" r="${p.sun.r}" fill="${p.sun.c}"/>`;
  for (let i = 0; i < 3; i++) s += `<ellipse cx="${f(200 + r() * 1200)}" cy="${f(90 + r() * 180)}" rx="${f(120 + r() * 120)}" ry="12" fill="#fff" fill-opacity="${p.night ? 0.06 : 0.3}" filter="url(#b8)"/>`;
  // tower behind
  s += `<rect x="1040" y="80" width="220" height="560" fill="${p.cityFar}" fill-opacity="0.8"/>`;
  for (let y = 110; y < 600; y += 34) s += `<rect x="1040" y="${y}" width="220" height="5" fill="#fff" fill-opacity="${p.night ? 0.1 : 0.35}"/>`;
  // floor deck
  s += `<rect x="0" y="${FLOOR}" width="${W}" height="${H - FLOOR}" fill="url(#floorG)"/>`;
  s += `<g stroke="${p.floorLine}" stroke-opacity="0.35" stroke-width="1.3">`;
  for (let x = -1200; x <= 2800; x += 110) {
    const b = sc([x, FLOOR], 7);
    s += `<line x1="${x}" y1="${FLOOR}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
  }
  for (let k = 0, sv = 1; k < 12; k++, sv *= 1.3) {
    const yy = VP[1] + (FLOOR - VP[1]) * sv;
    s += `<line x1="0" y1="${f(yy)}" x2="${W}" y2="${f(yy)}"/>`;
  }
  s += `</g>`;
  // clubhouse pavilion
  s += `<rect x="200" y="520" width="1200" height="170" fill="${p.night ? '#F0D29C' : mix(p.glass, '#7D8F9E', 0.35)}" fill-opacity="${p.night ? 0.92 : 1}"/>`;
  for (let x = 200; x <= 1400; x += 100) s += `<rect x="${x - 3}" y="520" width="6" height="170" fill="#3F3A35"/>`;
  if (!p.night) s += `<polygon points="${pts([[260, 520], [420, 520], [300, 690], [200, 690], [200, 600]])}" fill="#fff" fill-opacity="0.15"/>`;
  s += glow(800, 610, 500, p.lamp * 0.5);
  s += `<rect x="160" y="470" width="1280" height="50" fill="${light(p.stone, 0.4)}"/><rect x="160" y="520" width="1280" height="14" fill="${p.wood}"/>`;
  s += `<rect x="160" y="534" width="1280" height="8" fill="#000" fill-opacity="0.12"/>`;
  s += palmTree(110, FLOOR, 320, 16, p) + palmTree(1490, FLOOR, 350, -18, p);
  // pool
  const p0 = sd(0.9), p1 = sd(4.6);
  s += poly([sc([470, FLOOR], p0 * 0.98), sc([1130, FLOOR], p0 * 0.98), sc([1130, FLOOR], p1), sc([470, FLOOR], p1)], `fill="${light(p.stone, 0.45)}"`);
  s += `<linearGradient id="water" x1="0" y1="0" x2="0" y2="1"><stop offset="0" stop-color="${p.water[0]}"/><stop offset="1" stop-color="${p.water[1]}"/></linearGradient>`;
  s += poly([sc([490, FLOOR], p0), sc([1110, FLOOR], p0), sc([1110, FLOOR], p1), sc([490, FLOOR], p1)], `fill="url(#water)"`);
  for (let i = 0; i < 26; i++) {
    const d = 1 + r() * 3.4;
    const sv = sd(d);
    const c = sc([520 + r() * 560, FLOOR], sv);
    const wdt = (20 + r() * 40) * sv;
    s += `<path d="M${f(c[0] - wdt)} ${f(c[1])} q${f(wdt / 2)} -${f(3 * sv)} ${f(wdt)} 0 t${f(wdt)} 0" stroke="#fff" stroke-opacity="${p.night ? 0.18 : 0.45}" stroke-width="${f(1.4 * sv)}" fill="none"/>`;
  }
  if (p.night) for (const x of [600, 800, 1000]) { const c = sc([x, FLOOR], sd(2.2)); s += `<ellipse cx="${f(c[0])}" cy="${f(c[1])}" rx="60" ry="14" fill="#BFF0F0" fill-opacity="0.35" filter="url(#b12)"/>`; }
  // loungers
  const lounger = (x0: number, x1: number, d0: number, d1: number) => {
    const a = sd(d0), b = sd(d1);
    let t = shadow(x0, x1, a, b, 0.22);
    t += box3(x0, 640, x1, 668, a, b, { front: dark(p.wood, 0.05), top: p.wood, side: dark(p.wood, 0.15) });
    t += box3(x0 + 4, 628, x1 - 4, 642, a, b, { front: light(p.fabric, 0.2), top: '#FBF8F2', side: p.fabric });
    t += box3(x0 + 4, 585, x1 - 4, 630, a, sd(d0 + 0.2), { front: light(p.fabric, 0.15), top: '#FBF8F2', side: p.fabric });
    return t;
  };
  for (const x of [300, 450, 1010, 1160]) s += lounger(x, x + 110, 0.05, 0.75);
  // umbrella
  const us = sd(0.5);
  const ub = sc([1340, FLOOR], us), ut = sc([1340, 430], us);
  s += `<line x1="${f(ub[0])}" y1="${f(ub[1])}" x2="${f(ut[0])}" y2="${f(ut[1])}" stroke="${p.wood}" stroke-width="7"/>`;
  s += `<path d="M${f(ut[0] - 150)} ${f(ut[1] + 50)} Q${f(ut[0])} ${f(ut[1] - 30)} ${f(ut[0] + 150)} ${f(ut[1] + 50)} Z" fill="${p.fabric}"/><path d="M${f(ut[0] - 150)} ${f(ut[1] + 50)} H${f(ut[0] + 150)}" stroke="${p.accent}" stroke-width="5"/>`;
  s += plant(240, sd(2.6), p, 0.9, seed + 5) + plant(1360, sd(2.9), p, 0.9, seed + 6);
  return s;
}

function office(p: Pal, seed: number): string {
  let s = shell(p, 'carpet');
  // full-height glazing on back wall
  s += skyline(330, 170, 940, 520, p, seed, 0.62, 0.3);
  s += windowFrame(330, 170, 1270, 690, p, 6, '#3F3A35');
  s += `<rect x="330" y="420" width="940" height="5" fill="#3F3A35"/>`;
  s += lightPool(p, 330, 1270, 0, 2.2);
  // glass partition on left (meeting room)
  const far = 7;
  const gl = [sc([BW.x0, BW.y0], 1), sc([BW.x0, FLOOR], 1), sc([BW.x0, FLOOR], far), sc([BW.x0, BW.y0], far)];
  s += poly(gl, `fill="${p.glass}" fill-opacity="0.35"`);
  s += poly([sc([BW.x0, 400], 1), sc([BW.x0, 460], 1), sc([BW.x0, 460], far), sc([BW.x0, 400], far)], `fill="#fff" fill-opacity="0.35"`);
  s += `<g stroke="#3F3A35" stroke-width="3">`;
  for (const sv of [1.0, 1.35, 1.8, 2.5]) {
    const a = sc([BW.x0, BW.y0], sv), b = sc([BW.x0, FLOOR], sv);
    s += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}"/>`;
  }
  s += `</g>`;
  // linear ceiling lights
  for (const x of [610, 990]) {
    const a = sc([x, BW.y0], 1.05), b = sc([x, BW.y0], 4);
    s += `<line x1="${f(a[0])}" y1="${f(a[1])}" x2="${f(b[0])}" y2="${f(b[1])}" stroke="#FFF8E8" stroke-width="7" stroke-linecap="round"/>`;
  }
  // desks (benching rows running toward viewer)
  const desk = (x0: number, x1: number) => {
    const a = sd(0.8), b = sd(3.4);
    let t = shadow(x0, x1, a, b, 0.2);
    for (const d of [0.9, 3.3]) {
      const sv = sd(d);
      t += rectAt(x0 + 6, 612, x0 + 12, FLOOR, sv, `fill="#3F3A35"`) + rectAt(x1 - 12, 612, x1 - 6, FLOOR, sv, `fill="#3F3A35"`);
    }
    t += box3(x0, 600, x1, 612, a, b, { front: light(p.wood, 0.2), top: light(p.stone, 0.5) });
    // monitors + chairs along the row
    for (const d of [1.3, 2.2]) {
      const sv = sd(d);
      const cx = (x0 + x1) / 2;
      t += rectAt(cx - 4, 560, cx + 4, 600, sv, `fill="#3F3A35"`);
      t += rectAt(cx - 60, 500, cx + 60, 565, sv, `rx="4" fill="#2C2F33"`);
      t += rectAt(cx - 54, 506, cx + 54, 559, sv, `rx="2" fill="${p.night ? '#4E6C8C' : '#5E7286'}" fill-opacity="0.9"`);
    }
    return t;
  };
  s += desk(520, 700) + desk(900, 1080);
  // chairs on aisle sides
  const chair = (cx: number, d: number) => {
    const sv = sd(d);
    let t = rectAt(cx - 4, 640, cx + 4, FLOOR - 6, sv, `fill="#3F3A35"`);
    t += rectAt(cx - 34, FLOOR - 8, cx + 34, FLOOR, sv, `rx="3" fill="#3F3A35"`);
    t += rectAt(cx - 40, 560, cx + 40, 640, sv, `rx="${f(14 * sv)}" fill="${NAVY}" fill-opacity="0.92"`);
    t += rectAt(cx - 40, 624, cx + 40, 644, sv, `rx="6" fill="${mix(NAVY, '#FFFFFF', 0.15)}"`);
    return t;
  };
  s += chair(745, 1.75) + chair(855, 2.6) + chair(745, 2.6) + chair(855, 1.75);
  s += plant(1210, sd(1.0), p, 0.9, seed + 3);
  s += plant(390, sd(0.7), p, 0.8, seed + 4);
  return s;
}

const DRAW: Record<string, (p: Pal, seed: number) => string> = {
  living,
  bedroom_1: (p, sd0) => bedroom(p, sd0, 1),
  bedroom_2: (p, sd0) => bedroom(p, sd0, 2),
  kitchen,
  bathroom,
  balcony,
  view,
  building,
  amenity,
  office,
};

function svgFor(tag: string, base: Pal, seed: number): string {
  uid = 0;
  const stoneFloor = tag === 'bathroom' || tag === 'kitchen' || tag === 'amenity';
  const p: Pal = stoneFloor ? { ...base, floor: mix(base.stone, base.floor, 0.4), floorLine: dark(base.stone, 0.22) } : base;
  const defs = `<defs>
<filter id="b8" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="8"/></filter>
<filter id="b12" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="12"/></filter>
<filter id="b20" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="20"/></filter>
<filter id="b40" x="-50%" y="-50%" width="200%" height="200%"><feGaussianBlur stdDeviation="40"/></filter>
<radialGradient id="lampGlow"><stop offset="0" stop-color="#FFD9A0" stop-opacity="0.75"/><stop offset="0.4" stop-color="#FFD9A0" stop-opacity="0.25"/><stop offset="1" stop-color="#FFD9A0" stop-opacity="0"/></radialGradient>
<linearGradient id="floorG" gradientUnits="userSpaceOnUse" x1="0" y1="${FLOOR}" x2="0" y2="${H}"><stop offset="0" stop-color="${dark(p.floor, 0.08)}"/><stop offset="1" stop-color="${light(p.floor, 0.06)}"/></linearGradient>
<linearGradient id="ceilShade" x1="0" y1="1" x2="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.07"/></linearGradient>
<linearGradient id="sideShade" x1="1" y1="0" x2="0" y2="0"><stop offset="0" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#000" stop-opacity="0.08"/></linearGradient>
<radialGradient id="wallShade" cx="0.5" cy="0.35" r="0.8"><stop offset="0" stop-color="#fff" stop-opacity="0.12"/><stop offset="1" stop-color="#000" stop-opacity="0.06"/></radialGradient>
<radialGradient id="vig" cx="0.5" cy="0.5" r="0.75"><stop offset="0.55" stop-color="#000" stop-opacity="0"/><stop offset="1" stop-color="#1A140E" stop-opacity="${p.night ? 0.26 : 0.16}"/></radialGradient>
</defs>`;
  const body = DRAW[tag]!(p, seed);
  const warm = p.lamp > 0 ? `<rect width="${W}" height="${H}" fill="#FFB86B" fill-opacity="${f(p.lamp * 0.05)}"/>` : '';
  const label = `<g><rect x="32" y="${H - 32 - 50}" width="206" height="50" rx="25" fill="#111" fill-opacity="0.5"/>
<text x="135" y="${H - 32 - 15}" text-anchor="middle" font-family="Inter, Helvetica, Arial, sans-serif" font-size="27" font-weight="500" fill="#FFFFFF">Sample image</text></g>`;
  return `<svg xmlns="http://www.w3.org/2000/svg" width="${W}" height="${H}" viewBox="0 0 ${W} ${H}">${defs}<rect width="${W}" height="${H}" fill="${p.wall}"/>${body}${warm}<rect width="${W}" height="${H}" fill="url(#vig)"/>${label}</svg>`;
}

mkdirSync(OUT, { recursive: true });
const manifest: { file: string; tag: string; label: string; width: number; height: number; blurDataUrl: string }[] = [];
let n = 0;
for (const room of ROOMS) {
  for (let pi = 0; pi < PALETTES.length; pi++) {
    n += 1;
    const file = `placeholder-${String(n).padStart(2, '0')}-${room.tag}.webp`;
    const svg = svgFor(room.tag, PALETTES[pi]!, n * 101 + pi);
    const buf = await sharp(Buffer.from(svg)).webp({ quality: 74 }).toBuffer();
    writeFileSync(join(OUT, file), buf);
    const tiny = await sharp(buf).resize(16, 11).webp({ quality: 40 }).toBuffer();
    manifest.push({ file, tag: room.tag, label: room.label, width: W, height: H, blurDataUrl: `data:image/webp;base64,${tiny.toString('base64')}` });
  }
}
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify(manifest, null, 2) + '\n');
console.log(`wrote ${manifest.length} sample illustrations to public/seed/photos`);
