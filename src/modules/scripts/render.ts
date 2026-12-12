// Pure: render call script text with lead variables. Syntax: {{lead.first_name}} or {{first_name | fallback}}.
// Unknown variables render their fallback, or an empty-safe placeholder so the caller never reads raw braces.
export type ScriptVars = Record<string, string | number | null | undefined>;

const VAR = /\{\{\s*([a-z0-9_.]+)\s*(?:\|\s*([^}]*?))?\s*\}\}/gi;

export function renderScript(body: string, vars: ScriptVars): string {
  return body.replace(VAR, (_m, rawKey: string, fallback?: string) => {
    const key = rawKey.replace(/^(lead|contact|caller|org)\./, (p) => p); // keep namespaced keys
    const v = vars[key] ?? vars[rawKey.split('.').pop() ?? rawKey];
    if (v !== null && v !== undefined && String(v).trim() !== '') return String(v);
    if (fallback !== undefined && fallback.trim() !== '') return fallback.trim();
    return '[' + rawKey.split('.').pop()!.replace(/_/g, ' ') + ']';
  });
}

export function scriptVariables(body: string): string[] {
  const out = new Set<string>();
  for (const m of body.matchAll(VAR)) out.add(m[1]!);
  return [...out];
}

/** Variables the editor offers, with a sample value for the live preview. */
export const SCRIPT_VARIABLES: { key: string; label: string; sample: string }[] = [
  { key: 'lead.first_name', label: 'Lead first name', sample: 'Rahul' },
  { key: 'lead.name', label: 'Lead full name', sample: 'Rahul Demo' },
  { key: 'lead.locality', label: 'Preferred locality', sample: 'Lokhandwala' },
  { key: 'lead.bhk', label: 'BHK', sample: '2 BHK' },
  { key: 'lead.budget', label: 'Budget or rent', sample: '₹85K/month' },
  { key: 'lead.purpose', label: 'Buy or rent', sample: 'rent' },
  { key: 'lead.source', label: 'Lead source', sample: '99acres' },
  { key: 'caller.first_name', label: 'Your first name', sample: 'Asha' },
  { key: 'org.name', label: 'Company name', sample: 'Pranjal Properties' },
];

export function sampleVars(): ScriptVars {
  return Object.fromEntries(SCRIPT_VARIABLES.map((v) => [v.key, v.sample]));
}

export interface ScriptContent {
  sections: { title: string; body: string }[];
  objections: { trigger: string; reply: string }[];
  quickFields: string[];
}

/** Simple ranked search over objection snippets (trigger words first, then reply text). */
export function searchObjections(list: ScriptContent['objections'], q: string): ScriptContent['objections'] {
  const query = q.trim().toLowerCase();
  if (!query) return list;
  const words = query.split(/\s+/);
  return list
    .map((o) => {
      const t = o.trigger.toLowerCase();
      const r = o.reply.toLowerCase();
      let score = 0;
      for (const w of words) {
        if (t.includes(w)) score += 3;
        else if (r.includes(w)) score += 1;
        else return null;
      }
      return { o, score };
    })
    .filter((x): x is { o: ScriptContent['objections'][number]; score: number } => x !== null)
    .sort((a, b) => b.score - a.score)
    .map((x) => x.o);
}
