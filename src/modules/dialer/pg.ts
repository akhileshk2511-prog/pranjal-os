// Drizzle expands a JS array in sql`` into a parameter list; pass uuid arrays as one Postgres array literal instead.
export function pgUuidArray(ids: string[]): string {
  for (const id of ids) if (!/^[0-9a-f-]{36}$/i.test(id)) throw new Error('Invalid id');
  return `{${ids.join(',')}}`;
}
