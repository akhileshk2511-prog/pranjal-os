// TRAI TCCCPR helpers: DLT template matching, segment counting and the promotional time window.
import type { SmsKind } from './types';

const GSM7 =
  '@£$¥èéùìòÇ\nØø\rÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ !"#¤%&\'()*+,-./0123456789:;<=>?¡ABCDEFGHIJKLMNOPQRSTUVWXYZÄÖÑÜ§¿abcdefghijklmnopqrstuvwxyzäöñüà';
const GSM7_EXT = '^{}\\[~]|€\f';

/** Number of SMS parts a body needs (GSM-7: 160 / 153 per part, Unicode: 70 / 67). */
export function smsSegments(body: string): { segments: number; encoding: 'gsm7' | 'unicode'; length: number } {
  let units = 0;
  let unicode = false;
  for (const ch of body) {
    if (GSM7.includes(ch)) units += 1;
    else if (GSM7_EXT.includes(ch)) units += 2;
    else {
      unicode = true;
      break;
    }
  }
  if (unicode) {
    const length = [...body].length;
    return { segments: length <= 70 ? 1 : Math.ceil(length / 67), encoding: 'unicode', length };
  }
  return { segments: units <= 160 ? 1 : Math.ceil(units / 153), encoding: 'gsm7', length: units };
}

/** Converts a DLT template ("Hi {#var#}, your visit ...") into a strict matcher. */
export function dltMatcher(dltBody: string): RegExp {
  const parts = dltBody.split('{#var#}').map((p) => p.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));
  // A DLT variable may hold up to 30 characters.
  return new RegExp(`^${parts.join('[\\s\\S]{0,30}')}$`);
}

/** Our {{var}} placeholders become DLT {#var#} placeholders for registration on the operator portal. */
export function toDltPattern(body: string): string {
  return body.replace(/\{\{\s*[\w.]+\s*\}\}/g, '{#var#}');
}

/** True when the rendered body still fits the registered pattern (operators reject anything else). */
export function matchesDlt(templateBody: string, rendered: string): boolean {
  return dltMatcher(toDltPattern(templateBody)).test(rendered);
}

/** Promotional SMS may only be delivered 09:00 to 21:00 IST. */
export function inPromotionalWindow(now: Date = new Date()): boolean {
  const ist = new Date(now.getTime() + 5.5 * 3600_000);
  const h = ist.getUTCHours();
  return h >= 9 && h < 21;
}

export function validateSmsSend(i: { senderId?: string | null; dltTemplateId?: string | null; kind: SmsKind }): string | null {
  if (!i.dltTemplateId) return 'This SMS template has no DLT template id yet';
  if (!i.senderId) return 'This SMS template has no DLT header (sender id)';
  if (i.kind === 'promotional' ? !/^\d{6}$/.test(i.senderId) : !/^[A-Z]{6}$/.test(i.senderId)) {
    return i.kind === 'promotional' ? 'Promotional headers are 6 digits' : 'Transactional and service headers are 6 capital letters';
  }
  return null;
}
