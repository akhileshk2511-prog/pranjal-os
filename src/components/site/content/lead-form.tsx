'use client';
// Generic public lead form (contact, brochure request, owner listing). Works without JavaScript through the
// server action; with JavaScript it shows inline errors and the result without a page reload.
import Link from 'next/link';
import * as React from 'react';
import type { EnquiryState } from '@/modules/site/enquiry-actions';

type Action = (prev: EnquiryState, fd: FormData) => Promise<EnquiryState>;

export interface LeadFormProps {
  action: Action;
  kind?: 'enquiry' | 'callback' | 'owner_listing';
  intent?: 'buy' | 'rent' | 'lease' | 'sell' | 'let_out';
  submitLabel: string;
  messageLabel?: string;
  messageDefault?: string;
  hideMessage?: boolean;
  children?: React.ReactNode;
  testId?: string;
}

const input = 'h-12 w-full rounded-xl border border-sand-line bg-white px-4 text-ink outline-none transition-shadow placeholder:text-neutral-400 hover:border-neutral-300 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15';

export function LeadForm({ action, kind = 'enquiry', intent, submitLabel, messageLabel = 'Message', messageDefault, hideMessage, children, testId }: LeadFormProps) {
  const [state, formAction, pending] = React.useActionState(action, { status: 'idle' } as EnquiryState);
  const uid = React.useId();
  const err = state.fieldErrors ?? {};

  if (state.status === 'ok') {
    return (
      <div role="status" className="rounded-3xl border border-success/40 bg-success/10 p-6 text-ink [animation:scale-in_300ms_var(--ease-out)_both]" data-testid={testId ? `${testId}-ok` : undefined}>
        <p className="font-semibold">{state.message}</p>
        {state.leadCode ? <p className="mt-1 text-ui-sm text-slate">Reference {state.leadCode}</p> : null}
      </div>
    );
  }

  return (
    <form
      action={formAction}
      onSubmit={(e) => {
        const el = e.currentTarget.elements.namedItem('pageUrl');
        if (el instanceof HTMLInputElement) el.value = window.location.pathname;
      }}
      className="space-y-4"
      noValidate
      data-testid={testId}
    >
      <input type="hidden" name="kind" value={kind} />
      {intent ? <input type="hidden" name="intent" value={intent} /> : null}
      <input type="hidden" name="pageUrl" defaultValue="" />
      <div aria-hidden className="hidden">
        <label>Company website<input name="company_website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      {children}
      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-name`} className="text-ui-sm font-semibold text-ink">Your name</label>
          <input id={`${uid}-name`} name="name" autoComplete="name" required defaultValue={state.values?.name} className={input} aria-invalid={!!err.name} aria-describedby={err.name ? `${uid}-name-e` : undefined} />
          {err.name ? <p id={`${uid}-name-e`} className="text-ui-sm text-danger">{err.name}</p> : null}
        </div>
        <div className="flex flex-col gap-1">
          <label htmlFor={`${uid}-phone`} className="text-ui-sm font-semibold text-ink">Mobile number</label>
          <input id={`${uid}-phone`} name="phone" type="tel" inputMode="tel" autoComplete="tel" required defaultValue={state.values?.phone} className={input} aria-invalid={!!err.phone} aria-describedby={err.phone ? `${uid}-phone-e` : undefined} />
          {err.phone ? <p id={`${uid}-phone-e`} className="text-ui-sm text-danger">{err.phone}</p> : null}
        </div>
        <div className="flex flex-col gap-1 sm:col-span-2">
          <label htmlFor={`${uid}-email`} className="text-ui-sm font-semibold text-ink">Email (optional)</label>
          <input id={`${uid}-email`} name="email" type="email" autoComplete="email" defaultValue={state.values?.email} className={input} />
        </div>
        {!hideMessage ? (
          <div className="flex flex-col gap-1 sm:col-span-2">
            <label htmlFor={`${uid}-msg`} className="text-ui-sm font-semibold text-ink">{messageLabel}</label>
            <textarea id={`${uid}-msg`} name="message" rows={3} defaultValue={state.values?.message ?? messageDefault} className="w-full rounded-xl border border-sand-line bg-white px-4 py-3 text-ink outline-none transition-shadow hover:border-neutral-300 focus:border-brand-600 focus:ring-4 focus:ring-brand-600/15" />
          </div>
        ) : null}
      </div>
      <div className="space-y-2 text-ui-sm text-slate">
        <label className="flex items-start gap-2">
          <input type="checkbox" name="consent" required className="mt-1 size-4 accent-brand-600" aria-invalid={!!err.consent} />
          <span>I agree that Pranjal Properties may contact me about this request by call, WhatsApp, SMS or email, and process my details for that purpose. See our <Link className="underline" href="/legal/privacy">privacy notice</Link>.</span>
        </label>
        {err.consent ? <p className="text-danger">{err.consent}</p> : null}
        <label className="flex items-start gap-2">
          <input type="checkbox" name="marketing" className="mt-1 size-4 accent-brand-600" />
          <span>Send me matching properties and updates. I can opt out any time.</span>
        </label>
      </div>
      {state.status === 'error' && state.message ? <p role="alert" className="text-ui-sm text-danger">{state.message}</p> : null}
      <button type="submit" disabled={pending} className="press inline-flex h-13 min-h-12 w-full items-center justify-center gap-2 rounded-full bg-crimson-600 px-8 font-bold text-white transition-colors hover:bg-crimson-700 disabled:opacity-60 sm:w-auto">
        {pending ? 'Sending' : submitLabel}
      </button>
    </form>
  );
}
