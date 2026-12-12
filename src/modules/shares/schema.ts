import { z } from 'zod';

export const shareChannel = z.enum(['whatsapp', 'email', 'sms']);

export const shareListingsInput = z
  .object({
    leadId: z.uuid().optional(),
    contactId: z.uuid().optional(),
    listingIds: z.array(z.uuid()).min(1).max(10),
    channel: shareChannel,
    message: z.string().trim().max(1000).optional(),
  })
  .refine((v) => !!v.leadId || !!v.contactId, { message: 'Pick a lead or contact' });

export const shareMatchesInput = z.object({
  matchIds: z.array(z.uuid()).min(1).max(200),
  channel: shareChannel,
  message: z.string().trim().max(1000).optional(),
});

export const trackInput = z.object({
  event: z.enum(['open', 'photo_view', 'video_play', 'brochure_download', 'cta_click', 'map_open']),
  photoIndex: z.number().int().min(0).max(200).optional(),
  secondsViewed: z.number().min(0).max(86_400).optional(),
});
