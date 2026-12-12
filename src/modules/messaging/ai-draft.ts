// AI reply draft (stub). Until the AI adapter lands (M13) this picks a sensible draft from the customer's last
// message with simple intent rules, so the UI, the "AI draft" label and the review-before-send flow are real.
export function draftReply(lastInbound: string | null, o: { contactFirstName?: string | null; agentFirstName?: string | null }): string {
  const hi = o.contactFirstName ? `Hi ${o.contactFirstName}, ` : 'Hi, ';
  const sign = o.agentFirstName ? `\n${o.agentFirstName}` : '';
  const t = (lastInbound ?? '').toLowerCase();
  let body: string;
  if (/visit|see|weekend|saturday|sunday|tomorrow/.test(t)) body = 'happy to arrange a visit. Would Saturday at 11 am or Sunday at 4 pm work for you?';
  else if (/rent|price|cost|final|negotiat|budget/.test(t)) body = 'the asking rent is as listed and there is some room to discuss for the right tenant. Shall I check with the owner on your behalf?';
  else if (/photo|picture|video|pics/.test(t)) body = 'sure, sharing more photos and a short video shortly.';
  else if (/pet|dog|cat/.test(t)) body = 'let me confirm the society rules on pets with the owner and get back to you today.';
  else if (/call|phone|ring/.test(t)) body = 'sure, I will call you at the time you mentioned.';
  else if (/available|still/.test(t)) body = 'yes, it is still available. When would you like to see it?';
  else body = 'thanks for your message. Let me check and get back to you shortly.';
  return `${hi}${body}${sign}`;
}
