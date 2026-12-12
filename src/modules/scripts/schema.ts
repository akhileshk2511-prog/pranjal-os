import { z } from 'zod';

export const scriptContentSchema = z.object({
  sections: z
    .array(z.object({ title: z.string().trim().min(1, 'Add a section title').max(80), body: z.string().trim().min(1, 'Write what the caller says').max(4000) }))
    .min(1, 'A script needs at least one section')
    .max(20),
  objections: z
    .array(z.object({ trigger: z.string().trim().min(1, 'What does the lead say?').max(120), reply: z.string().trim().min(1, 'Add a reply').max(1500) }))
    .max(60),
  quickFields: z.array(z.string()).max(12),
});

export const saveScriptInput = z.object({
  /** Any row of the script family; a save always creates a new version. Omit to create a new script. */
  scriptId: z.uuid().optional(),
  name: z.string().trim().min(2, 'Give the script a name').max(80),
  campaignId: z.uuid().nullable().optional(),
  content: scriptContentSchema,
});
export type SaveScriptInput = z.infer<typeof saveScriptInput>;

export const restoreVersionInput = z.object({ scriptId: z.uuid() });
export const archiveScriptInput = z.object({ scriptId: z.uuid(), archived: z.boolean() });

/** Fields the caller can edit inline from the call screen (keys on the requirement and lead). */
export const QUICK_FIELDS: { key: string; label: string }[] = [
  { key: 'bhk', label: 'BHK' },
  { key: 'budget', label: 'Budget or rent' },
  { key: 'localities', label: 'Localities' },
  { key: 'possession', label: 'Move-in or possession' },
  { key: 'furnishing', label: 'Furnishing' },
  { key: 'temperature', label: 'Hot, warm or cold' },
];
