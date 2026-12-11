// Fails when UI copy or message files contain em or en dashes (project copy rule).
import { readdirSync, readFileSync, statSync } from 'node:fs';
import { join } from 'node:path';

const roots = ['src/app', 'src/components', 'src/modules', 'messages'];
const bad = /[–—]/;
const hits: string[] = [];
function walk(dir: string): void {
  let entries: string[];
  try {
    entries = readdirSync(dir);
  } catch {
    return;
  }
  for (const name of entries) {
    const p = join(dir, name);
    if (statSync(p).isDirectory()) walk(p);
    else if (/\.(tsx?|json|mdx?)$/.test(name)) {
      readFileSync(p, 'utf8')
        .split('\n')
        .forEach((line, i) => {
          if (bad.test(line)) hits.push(`${p}:${i + 1}: ${line.trim().slice(0, 100)}`);
        });
    }
  }
}
roots.forEach(walk);
if (hits.length) {
  console.error('Em or en dashes found (use commas, colons or "to"):\n' + hits.join('\n'));
  process.exit(1);
}
console.log('no em or en dashes');
