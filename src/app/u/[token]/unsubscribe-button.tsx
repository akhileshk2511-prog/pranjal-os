'use client';
import * as React from 'react';
import { Button } from '@/components/ui/button';
import { confirmUnsubscribe } from './actions';

export function UnsubscribeButton({ token }: { token: string }) {
  const [state, setState] = React.useState<'idle' | 'busy' | 'done' | 'error'>('idle');
  if (state === 'done') return <p role="status" className="text-body text-success-text">You are unsubscribed. You will not get these messages again.</p>;
  return (
    <div className="flex flex-col gap-2">
      <Button
        onClick={async () => {
          setState('busy');
          const r = await confirmUnsubscribe(token);
          setState(r.ok ? 'done' : 'error');
        }}
        disabled={state === 'busy'}
      >
        Unsubscribe
      </Button>
      {state === 'error' ? <p role="alert" className="text-ui-sm text-danger-text">This link has expired. Reply to the message and we will remove you.</p> : null}
    </div>
  );
}
