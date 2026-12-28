'use client';
// A question with tap-to-answer choices on WhatsApp: up to 3 become reply buttons, 4 to 10 become a menu.
import * as React from 'react';
import { Plus, Send, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Textarea } from '@/components/ui/textarea';
import { MAX_BUTTONS, MAX_ROWS } from '../types';

export interface Choices {
  body: string;
  buttons?: string[];
  list?: { button: string; rows: { title: string }[] };
}

export function ChoicesForm({ initialBody, busy, onSend }: { initialBody: string; busy: boolean; onSend: (v: Choices) => void | Promise<void> }) {
  const [body, setBody] = React.useState(initialBody);
  const [options, setOptions] = React.useState(['', '']);
  const [menu, setMenu] = React.useState('Choose one');
  const filled = options.map((o) => o.trim()).filter(Boolean);
  const isMenu = options.length > MAX_BUTTONS;
  const same = new Set(filled.map((o) => o.toLowerCase())).size !== filled.length;
  const ready = !!body.trim() && filled.length > 0 && !same && (!isMenu || !!menu.trim());

  function send() {
    const text = body.trim();
    void onSend(filled.length > MAX_BUTTONS ? { body: text, list: { button: menu.trim(), rows: filled.map((title) => ({ title })) } } : { body: text, buttons: filled.map((o) => o.slice(0, 20)) });
  }

  return (
    <div className="flex flex-col gap-2" data-testid="choices-form">
      <Textarea aria-label="Question" rows={3} maxLength={1024} value={body} onChange={(e) => setBody(e.target.value)} placeholder="Are you looking to rent or buy?" />
      {options.map((o, i) => (
        <div key={i} className="flex items-center gap-1">
          <Input
            aria-label={`Choice ${i + 1}`}
            maxLength={isMenu ? 24 : 20}
            value={o}
            placeholder={['Rent', 'Buy'][i] ?? `Choice ${i + 1}`}
            onChange={(e) => setOptions(options.map((x, j) => (j === i ? e.target.value : x)))}
          />
          {options.length > 1 ? (
            <Button type="button" size="icon-sm" variant="ghost" aria-label={`Remove choice ${i + 1}`} onClick={() => setOptions(options.filter((_, j) => j !== i))}>
              <X />
            </Button>
          ) : null}
        </div>
      ))}
      {options.length < MAX_ROWS ? (
        <Button type="button" size="sm" variant="ghost" className="self-start" onClick={() => setOptions([...options, ''])}>
          <Plus /> Add a choice
        </Button>
      ) : null}
      {isMenu ? (
        <label className="text-caption text-fg-muted">
          Menu button text
          <Input className="mt-1" maxLength={20} value={menu} onChange={(e) => setMenu(e.target.value)} />
        </label>
      ) : null}
      <p className="text-caption text-fg-muted">{same ? 'Each choice needs a different text.' : isMenu ? 'More than 3 choices are sent as a menu.' : 'Up to 3 choices are sent as buttons.'}</p>
      <Button type="button" size="sm" disabled={busy || !ready} onClick={send} data-testid="send-choices">
        <Send /> Send
      </Button>
    </div>
  );
}
