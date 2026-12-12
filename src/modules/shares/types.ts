// Shared listing types (client and server safe).
export type ShareChannel = 'whatsapp' | 'email' | 'sms';

export interface ShareListingsInput {
  /** One of leadId or contactId. With only a contact, the contact's latest open lead is used for the timeline. */
  leadId?: string;
  contactId?: string;
  listingIds: string[];
  channel: ShareChannel;
  /** Optional personal note placed above the links. */
  message?: string;
}

export interface ShareLink {
  listingId: string;
  code: string;
  url: string;
  title: string;
}

export type ShareResult =
  | { ok: true; messageId: string; status: 'queued' | 'sent' | 'failed'; links: ShareLink[]; leadId: string | null; contactId: string; error?: string }
  | { ok: false; reason: 'opted_out' | 'dnd' | 'no_consent' | 'invalid' | 'do_not_contact' | 'bounced' | 'no_template' | 'not_found'; message: string };

/** Realtime event on `user:{sharedBy}` when a lead opens a shared link. */
export const SHARE_OPENED_EVENT = 'share.opened';
export interface ShareOpenedPayload {
  leadId: string | null;
  leadCode: string | null;
  contactName: string;
  listingTitle: string;
  listingCode: string;
  openCount: number;
}
