// Rules for WhatsApp reply buttons and list menus, shared by the inbox and the public API. Limits are Meta's.
import { z } from 'zod';
import { MAX_BUTTONS, MAX_ROWS } from './types';

export const interactiveShape = {
  body: z.string().trim().min(1).max(1024),
  /** Up to 3 buttons of 20 characters. */
  buttons: z.array(z.string().trim().min(1).max(20)).min(1).max(MAX_BUTTONS).optional(),
  /** Or a menu of up to 10 choices. */
  list: z
    .object({
      button: z.string().trim().min(1).max(20),
      rows: z.array(z.object({ title: z.string().trim().min(1).max(24), description: z.string().trim().max(72).optional() })).min(1).max(MAX_ROWS),
    })
    .optional(),
};

type Input = { buttons?: string[] | undefined; list?: { button: string; rows: { title: string; description?: string | undefined }[] } | undefined };

export function checkInteractive(v: Input, ctx: z.RefinementCtx): void {
  if (!!v.buttons === !!v.list) ctx.addIssue({ code: 'custom', path: ['buttons'], message: 'Send either buttons or a list' });
  const titles = (v.buttons ?? v.list?.rows.map((r) => r.title) ?? []).map((t) => t.toLowerCase());
  if (new Set(titles).size !== titles.length) ctx.addIssue({ code: 'custom', path: [v.list ? 'list' : 'buttons'], message: 'Each choice needs a different text' });
}

export function interactiveContent(v: Input) {
  return v.list
    ? { list: { button: v.list.button, rows: v.list.rows.map((r, i) => ({ id: `row_${i + 1}`, title: r.title, ...(r.description ? { description: r.description } : {}) })) } }
    : { buttons: (v.buttons ?? []).map((title, i) => ({ id: `btn_${i + 1}`, title })) };
}
