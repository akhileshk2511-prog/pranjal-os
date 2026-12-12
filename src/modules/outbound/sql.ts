// Postgres array literal for uuid/text lists inside drizzle `sql` templates (drizzle expands JS arrays into tuples).
export function pgArray(values: readonly string[]): string {
  return `{${values.map((v) => `"${v.replace(/["\\]/g, '\\$&')}"`).join(',')}}`;
}
