// Unsubscribe page. Opening the link changes nothing (mail scanners open links); the button confirms.
import type { Metadata } from 'next';
import { Suspense } from 'react';
import { isValidUnsubscribeToken } from '@/modules/outbound/unsubscribe';
import { UnsubscribeButton } from './unsubscribe-button';

export const metadata: Metadata = { title: 'Unsubscribe', robots: { index: false, follow: false } };

async function Body({ params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const valid = token === 'preview' || isValidUnsubscribeToken(token);
  return valid ? (
    <>
      <p className="text-body text-fg-muted">Stop marketing messages from Pranjal Properties on this channel. Replies about a home you are already discussing are not affected.</p>
      {token === 'preview' ? <p className="text-ui-sm text-fg-muted">This is a preview link.</p> : <UnsubscribeButton token={token} />}
    </>
  ) : (
    <p className="text-body text-fg-muted">This link is not valid. Reply to the message you received and we will remove you.</p>
  );
}

export default function Page({ params }: PageProps<'/u/[token]'>) {
  return (
    <main className="mx-auto flex max-w-md flex-col gap-4 px-4 py-16">
      <h1 className="font-display text-h2 font-bold text-fg">Unsubscribe</h1>
      <Suspense fallback={null}>
        <Body params={params} />
      </Suspense>
    </main>
  );
}
