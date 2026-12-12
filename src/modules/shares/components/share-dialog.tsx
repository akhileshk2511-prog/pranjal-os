'use client';
// Pick a channel and an optional note, then share. Used by the matches panel (bulk) and listing/lead screens.
import * as React from 'react';
import { Mail, MessageCircle, MessageSquareText, Send } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog';
import { Textarea } from '@/components/ui/textarea';
import { cn } from '@/lib/utils';
import type { ShareChannel } from '../types';

const OPTIONS: { value: ShareChannel; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { value: 'whatsapp', label: 'WhatsApp', icon: MessageCircle },
  { value: 'email', label: 'Email', icon: Mail },
  { value: 'sms', label: 'SMS', icon: MessageSquareText },
];

export function ShareDialog({
  open,
  onOpenChange,
  title,
  description,
  pending,
  onShare,
}: {
  open: boolean;
  onOpenChange: (o: boolean) => void;
  title: string;
  description?: string;
  pending?: boolean;
  onShare: (v: { channel: ShareChannel; message?: string }) => void;
}) {
  const [channel, setChannel] = React.useState<ShareChannel>('whatsapp');
  const [message, setMessage] = React.useState('');
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent data-testid="share-dialog">
        <DialogHeader>
          <DialogTitle>{title}</DialogTitle>
          <DialogDescription>{description ?? 'Each listing gets its own tracked link. You will see when it is opened.'}</DialogDescription>
        </DialogHeader>
        <div role="radiogroup" aria-label="Channel" className="grid grid-cols-3 gap-2">
          {OPTIONS.map((o) => (
            <button
              key={o.value}
              type="button"
              role="radio"
              aria-checked={channel === o.value}
              onClick={() => setChannel(o.value)}
              className={cn('flex flex-col items-center gap-1 rounded-md border px-3 py-2 text-ui-sm', channel === o.value ? 'border-primary bg-brand-50 font-semibold dark:bg-brand-800' : 'border-border')}
            >
              <o.icon className="size-5" />
              {o.label}
            </button>
          ))}
        </div>
        <label className="flex flex-col gap-1.5 text-ui-sm">
          <span>Personal note (optional)</span>
          <Textarea rows={3} value={message} onChange={(e) => setMessage(e.target.value)} placeholder="Leave empty to use the approved template" maxLength={1000} />
        </label>
        <DialogFooter>
          <Button variant="ghost" onClick={() => onOpenChange(false)}>
            Cancel
          </Button>
          <Button onClick={() => onShare({ channel, message: message.trim() || undefined })} disabled={pending}>
            <Send aria-hidden /> Send
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
