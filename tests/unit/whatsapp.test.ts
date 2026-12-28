// M7 lane A: WhatsApp adapter pieces that need no database. Window rules, Cloud API parsing and signing,
// send payloads, the mock's scripted receipts and replies, template filling and the inbox list helpers.
import { describe, expect, it, vi } from 'vitest';

vi.mock('server-only', () => ({}));
vi.mock('@/lib/jobs', () => ({ enqueue: vi.fn(async () => 'job') }));

import { cloudInboundFixture, interactivePayload, mediaPayload, parseCloudWebhook, signHub, templatePayload, textPayload, verifyHubSignature } from '@/integrations/whatsapp/cloud';
import { mockReplyText, mockWaOutcome, planMockSend } from '@/integrations/whatsapp/mock';
import { isWindowOpen, needsWindow, windowClosesAt, windowLabel, windowRemainingMs } from '@/integrations/whatsapp/window';
import { whatsapp, WA_PROVIDERS, WhatsAppNotConfiguredError } from '@/integrations/whatsapp';
import { placeholders, renderTemplate, templateValues } from '@/modules/messaging/render';
import { nextStatus, type ConversationItem, type MessageItem } from '@/modules/messaging/types';
import { matchesFilter, upsertConversation, upsertMessage } from '@/modules/messaging/components/inbox-store';
import { draftReply } from '@/modules/messaging/ai-draft';

const NOW = Date.parse('2026-12-12T10:00:00Z');
const H = 3_600_000;

describe('24 hour window', () => {
  it('is open for 24 hours after the last customer message and closed after', () => {
    expect(isWindowOpen(new Date(NOW - 23 * H), NOW)).toBe(true);
    expect(isWindowOpen(new Date(NOW - 24 * H - 1), NOW)).toBe(false);
    expect(isWindowOpen(null, NOW)).toBe(false);
    expect(windowClosesAt(new Date(NOW).toISOString())!.getTime()).toBe(NOW + 24 * H);
    expect(windowRemainingMs(new Date(NOW - 20 * H), NOW)).toBe(4 * H);
  });
  it('labels the time left and the closed state', () => {
    expect(windowLabel(new Date(NOW - 20.5 * H), NOW)).toBe('Window open, 3 h 30 min left');
    expect(windowLabel(new Date(NOW - 23.9 * H), NOW)).toMatch(/^Window open, \d+ min left$/);
    expect(windowLabel(new Date(NOW - 30 * H), NOW)).toBe('Window closed. Templates only.');
    expect(windowLabel(null, NOW)).toBe('No reply yet. Templates only.');
  });
  it('only free-form messages need the window', () => {
    expect(needsWindow('text')).toBe(true);
    expect(needsWindow('media')).toBe(true);
    expect(needsWindow('interactive')).toBe(true);
    expect(needsWindow('template')).toBe(false);
    expect(needsWindow('note')).toBe(false);
  });
});

describe('Cloud API webhook parsing', () => {
  it('parses a text message with the profile name, business number and a CTWA referral', () => {
    const body = cloudInboundFixture({ id: 'wamid.1', from: '+919000061234', name: 'Sample Person', text: 'Hi', businessNumber: '+912200000000', referral: { source_type: 'ad', source_id: 'ad1', headline: '2 BHK' } });
    const [e] = parseCloudWebhook(body, 'meta_cloud', 'org-1');
    expect(e).toMatchObject({ type: 'message', provider: 'meta_cloud', orgId: 'org-1', externalId: 'wamid.1', from: '+919000061234', to: '+912200000000', profileName: 'Sample Person', kind: 'text', text: 'Hi' });
    expect(e!.type === 'message' && e!.referral?.source_id).toBe('ad1');
  });
  it('parses media, buttons and statuses including failures', () => {
    const body = {
      entry: [
        {
          changes: [
            {
              field: 'messages',
              value: {
                messages: [
                  { id: 'm2', from: '919000061235', type: 'image', image: { id: 'media1', mime_type: 'image/jpeg', caption: 'Hall' } },
                  { id: 'm3', from: '919000061235', type: 'interactive', interactive: { button_reply: { id: 'yes', title: 'Yes' } } },
                ],
                statuses: [
                  { id: 'out1', status: 'read', timestamp: '1765533600' },
                  { id: 'out2', status: 'failed', errors: [{ code: 131026, message: 'Message undeliverable' }] },
                  { id: 'out3', status: 'deleted' },
                ],
              },
            },
          ],
        },
      ],
    };
    const ev = parseCloudWebhook(body, 'gupshup');
    expect(ev).toHaveLength(4);
    expect(ev[0]).toMatchObject({ kind: 'image', text: 'Hall', media: { mediaId: 'media1', mime: 'image/jpeg' } });
    expect(ev[1]).toMatchObject({ kind: 'interactive', text: 'Yes' });
    expect(ev[2]).toMatchObject({ type: 'status', providerMessageId: 'out1', status: 'read', at: new Date(1765533600 * 1000).toISOString() });
    expect(ev[3]).toMatchObject({ type: 'status', status: 'failed', error: expect.stringMatching(/may not be on WhatsApp/) });
  });
  it('verifies X-Hub-Signature-256', () => {
    const raw = '{"a":1}';
    expect(verifyHubSignature('s3cret', raw, signHub('s3cret', raw))).toBe(true);
    expect(verifyHubSignature('s3cret', raw, signHub('other', raw))).toBe(false);
    expect(verifyHubSignature('s3cret', raw, null)).toBe(false);
  });
});

describe('send payloads', () => {
  it('builds Cloud API bodies', () => {
    expect(textPayload('+91 90000 61234', 'Hi')).toMatchObject({ to: '919000061234', type: 'text', text: { body: 'Hi' } });
    expect(templatePayload('+919000061234', 'inbox_follow_up', 'en', ['Asha', 'L-1'])).toMatchObject({
      type: 'template',
      template: { name: 'inbox_follow_up', language: { code: 'en' }, components: [{ type: 'body', parameters: [{ type: 'text', text: 'Asha' }, { type: 'text', text: 'L-1' }] }] },
    });
    expect(mediaPayload('+919000061234', 'document', 'https://x/a.pdf', 'Brochure', 'a.pdf')).toMatchObject({ type: 'document', document: { link: 'https://x/a.pdf', caption: 'Brochure', filename: 'a.pdf' } });
    const i = interactivePayload('+919000061234', 'Visit?', [{ id: 'a', title: 'Saturday' }, { id: 'b', title: 'Sunday' }, { id: 'c', title: 'Later' }, { id: 'd', title: 'Too many' }]);
    expect((i.interactive.action.buttons as unknown[]).length).toBe(3);
  });
});

describe('mock adapter', () => {
  it('decides the outcome from the last digit', () => {
    expect(mockWaOutcome('+919000061238')).toBe('failed');
    expect(mockWaOutcome('+919000061230')).toBe('delivered');
    expect(mockWaOutcome('+919000061239')).toBe('read');
    expect(mockWaOutcome('+919000061234')).toBe('read_reply');
  });
  it('scripts delivered, read and a sample reply in order', () => {
    const steps = planMockSend({ orgId: 'o', to: '+919000061234' }, 'wamid.x', new Date(NOW), true);
    expect(steps.map((s) => (s.event.type === 'status' ? s.event.status : 'reply'))).toEqual(['delivered', 'read', 'reply']);
    const reply = steps[2]!.event;
    expect(reply.type === 'message' && reply.from).toBe('+919000061234');
    expect(reply.type === 'message' && reply.text).toMatch(/\(sample reply\)$/);
    expect(planMockSend({ orgId: 'o', to: '+919000061234' }, 'wamid.x', new Date(NOW), false)).toHaveLength(2);
    expect(planMockSend({ orgId: 'o', to: '+919000061238' }, 'wamid.x', new Date(NOW))).toMatchObject([{ event: { status: 'failed' } }]);
    expect(mockReplyText('a')).toBe(mockReplyText('a'));
  });
  it('real providers refuse to send without LIVE_MODE and keys', async () => {
    expect(Object.keys(WA_PROVIDERS).sort()).toEqual(['aisensy', 'gallabox', 'gupshup', 'interakt', 'meta_cloud', 'wati']);
    for (const k of Object.keys(WA_PROVIDERS) as (keyof typeof WA_PROVIDERS)[]) {
      const a = whatsapp(k);
      expect(a.live).toBe(false);
      await expect(a.sendText({ orgId: 'o', messageId: 'm', to: '+919000061234', body: 'x' })).rejects.toBeInstanceOf(WhatsAppNotConfiguredError);
    }
    expect(whatsapp().key).toBe('mock');
  });
});

describe('templates and inbox helpers', () => {
  it('fills variables with fallbacks and leaves unknown placeholders', () => {
    const vars = [
      { key: '1', field: 'contact.firstName', fallback: 'there' },
      { key: '2', field: 'lead.code', fallback: 'with us' },
    ];
    expect(renderTemplate('Hi {{1}}, about {{2}} {{9}}', vars, { 'contact.firstName': 'Asha', 'lead.code': '' })).toBe('Hi Asha, about with us {{9}}');
    expect(templateValues(vars, {})).toEqual(['there', 'with us']);
    expect(placeholders('{{1}} {{2}} {{1}}')).toEqual(['1', '2']);
  });
  it('never moves a tick backwards; failed wins', () => {
    expect(nextStatus('read', 'delivered')).toBe('read');
    expect(nextStatus('sent', 'read')).toBe('read');
    expect(nextStatus('delivered', 'failed')).toBe('failed');
    expect(nextStatus('failed', 'read')).toBe('failed');
  });
  const conv = (id: string, at: string, extra: Partial<ConversationItem> = {}): ConversationItem => ({
    id, channel: 'whatsapp', status: 'open', contactId: null, contactName: id, addressMasked: null, leadId: null, leadCode: null,
    assignedUserId: null, assignedName: null, lastMessageAt: at, lastInboundAt: at, preview: null, unreadCount: 0, botPaused: false, ...extra,
  });
  it('keeps the list newest first and drops rows that stop matching the view', () => {
    let list = [conv('a', '2026-12-12T09:00:00Z'), conv('b', '2026-12-12T08:00:00Z')];
    list = upsertConversation(list, conv('b', '2026-12-12T09:30:00Z'), { view: 'all' }, 'me');
    expect(list.map((c) => c.id)).toEqual(['b', 'a']);
    list = upsertConversation(list, conv('a', '2026-12-12T09:00:00Z', { assignedUserId: 'other' }), { view: 'unassigned' }, 'me');
    expect(list.map((c) => c.id)).toEqual(['b']);
    expect(matchesFilter(conv('c', 'x', { status: 'closed' }), { view: 'all' }, 'me')).toBe(false);
    expect(matchesFilter(conv('c', 'x', { status: 'closed' }), { view: 'closed' }, 'me')).toBe(true);
    expect(matchesFilter(conv('c', 'x', { assignedUserId: 'me', channel: 'email' }), { view: 'mine', channel: 'whatsapp' }, 'me')).toBe(false);
    expect(matchesFilter(conv('c', 'x', { unreadCount: 0 }), { view: 'all', unreadOnly: true }, 'me')).toBe(false);
  });
  it('appends or replaces messages by id', () => {
    const m = (id: string, at: string): MessageItem => ({
      id, conversationId: 'c', direction: 'inbound', body: id, media: [], isInternalNote: false, isAiDraft: false, status: 'received',
      senderUserId: null, senderName: null, templateName: null, error: null, replyTo: null, reactions: {}, interactive: null, createdAt: at, deliveredAt: null, readAt: null,
    });
    let l = [m('1', '2026-12-12T09:00:00Z')];
    l = upsertMessage(l, m('2', '2026-12-12T09:01:00Z'));
    l = upsertMessage(l, { ...m('1', '2026-12-12T09:00:00Z'), body: 'edited' });
    l = upsertMessage(l, m('0', '2026-12-12T08:00:00Z'));
    expect(l.map((x) => x.body)).toEqual(['0', 'edited', '2']);
  });
  it('drafts a reply from the last customer message', () => {
    expect(draftReply('Can I visit this weekend?', { contactFirstName: 'Asha', agentFirstName: 'Ravi' })).toMatch(/^Hi Asha, happy to arrange a visit.*\nRavi$/s);
    expect(draftReply(null, {})).toMatch(/^Hi, thanks for your message/);
  });
});
