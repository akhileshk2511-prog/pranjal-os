// Client WhatsApp for visits (confirmation, reminders). Development: logged only, nothing is sent.
// M7 messaging swaps the body for an approved utility template through the WhatsApp adapter, which stays a mock
// unless LIVE_MODE=true and keys are set.
export async function sendClientWhatsApp(m: { orgId: string; contactId: string; text: string }): Promise<void> {
  if (process.env.NODE_ENV !== 'test') console.log(`[whatsapp:mock] visit message to contact ${m.contactId}: ${m.text}`);
}
