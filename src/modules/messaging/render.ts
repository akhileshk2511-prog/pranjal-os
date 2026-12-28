// Template variable filling ({{1}}, {{2}} ... or {{name}}). Pure; used by the template picker preview and the send path.

export interface TemplateVariable {
  key: string;
  field: string;
  fallback: string;
}

export interface RenderContext {
  [field: string]: string | null | undefined;
}

/** Values in placeholder order, for providers that take numbered parameters ({{1}}, {{2}} ...). */
export function templateParams(body: string, vars: TemplateVariable[], ctx: RenderContext): string[] {
  return placeholders(body).map((k) => renderTemplate(`{{${k}}}`, vars, ctx));
}

/** Values in variable order, from the context or each variable's fallback. */
export function templateValues(vars: TemplateVariable[], ctx: RenderContext): string[] {
  return vars.map((v) => {
    const val = ctx[v.field];
    return val && val.trim() ? val.trim() : v.fallback;
  });
}

/** Replace {{key}} placeholders. Unknown placeholders are left as they are so the sender sees them. */
export function renderTemplate(body: string, vars: TemplateVariable[], ctx: RenderContext): string {
  const values = templateValues(vars, ctx);
  const byKey = new Map(vars.map((v, i) => [v.key, values[i]!]));
  return body.replace(/\{\{\s*([\w.]+)\s*\}\}/g, (m, k: string) => byKey.get(k) ?? m);
}

/** Placeholders found in a body, in order of first use. */
export function placeholders(body: string): string[] {
  const out: string[] = [];
  for (const m of body.matchAll(/\{\{\s*([\w.]+)\s*\}\}/g)) if (!out.includes(m[1]!)) out.push(m[1]!);
  return out;
}
