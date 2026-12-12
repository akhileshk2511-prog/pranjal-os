// Who may receive what. Pure rules, shared by 1:1 sends, shares, broadcasts and email campaigns.
// Marketing needs a recorded opt-in (DPDP Act). Service messages to someone who enquired are allowed
// unless they opted out. Opt-outs, bounces and do-not-contact always win.

export type OutChannel = 'whatsapp' | 'sms' | 'email';
export type Purpose = 'marketing' | 'service';
export type SkipReason = 'opted_out' | 'dnd' | 'no_consent' | 'invalid' | 'do_not_contact' | 'bounced';

export type ConsentState = 'granted' | 'withdrawn';

export interface RecipientFacts {
  address: string | null;
  doNotContact: boolean;
  /** TRAI NCPR registry hit. */
  dnd: boolean;
  /** Latest status per consent purpose. */
  consents: Partial<Record<string, ConsentState>>;
  /** Live suppression rows matching this address (channel-specific or all channels). */
  suppressions: { reason: string; channel: string | null }[];
}

export const SKIP_LABEL: Record<SkipReason, string> = {
  opted_out: 'Opted out',
  dnd: 'On the DND registry',
  no_consent: 'No marketing consent',
  invalid: 'No valid number or email',
  do_not_contact: 'Marked do not contact',
  bounced: 'Email bounced before',
};

export function checkEligibility(channel: OutChannel, purpose: Purpose, f: RecipientFacts): { ok: true } | { ok: false; reason: SkipReason } {
  if (!f.address) return { ok: false, reason: 'invalid' };
  if (f.doNotContact) return { ok: false, reason: 'do_not_contact' };
  const sup = f.suppressions.find((s) => s.channel == null || s.channel === channel);
  if (sup) {
    if (sup.reason === 'bounced' || sup.reason === 'invalid') return { ok: false, reason: channel === 'email' ? 'bounced' : 'invalid' };
    if (sup.reason === 'dnd_registry') {
      if (purpose === 'marketing' && channel !== 'email') return { ok: false, reason: 'dnd' };
    } else return { ok: false, reason: 'opted_out' };
  }
  if (f.consents[channel] === 'withdrawn') return { ok: false, reason: 'opted_out' };
  if (purpose === 'marketing') {
    if (f.consents.marketing === 'withdrawn') return { ok: false, reason: 'opted_out' };
    if (channel === 'sms' && f.dnd) return { ok: false, reason: 'dnd' };
    if (f.consents.marketing !== 'granted' && f.consents[channel] !== 'granted') return { ok: false, reason: 'no_consent' };
  }
  return { ok: true };
}

/** The address a channel uses for a contact. */
export function addressFor(channel: OutChannel, c: { primaryPhone: string | null; whatsappPhone: string | null; primaryEmail: string | null }): string | null {
  if (channel === 'email') return c.primaryEmail?.trim().toLowerCase() || null;
  if (channel === 'whatsapp') return c.whatsappPhone || c.primaryPhone || null;
  return c.primaryPhone || null;
}
