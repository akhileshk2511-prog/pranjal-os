'use client';
import Link from 'next/link';
// Schedule a visit / ask a question / request a callback. Posts to a server action, so it also works
// without JavaScript (the day and time chips are plain radio inputs). Success replaces the form inline.
import { useActionState, useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { submitEnquiry, type EnquiryState } from '@/modules/site/enquiry-actions';
import { CONSENT_COOKIE, decodeConsent } from '@/lib/tracking/touch';
import { trackEvent } from '@/lib/tracking/pixels';

type Kind = 'visit_request' | 'enquiry' | 'callback';
const KINDS: { id: Kind; label: string }[] = [
  { id: 'visit_request', label: 'Schedule a visit' },
  { id: 'enquiry', label: 'Ask a question' },
  { id: 'callback', label: 'Call me back' },
];
const SLOTS = [
  { id: 'morning', label: 'Morning', hint: '10 am to 1 pm' },
  { id: 'afternoon', label: 'Afternoon', hint: '1 pm to 4 pm' },
  { id: 'evening', label: 'Evening', hint: '4 pm to 7 pm' },
] as const;

const noop = () => () => {};
/** Today's date in India, only on the client (the page itself is static). */
function istToday(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Kolkata' }).format(new Date());
}

function nextDays(today: string, n = 7): { value: string; day: string; date: string }[] {
  const [y, m, d] = today.split('-').map(Number) as [number, number, number];
  return Array.from({ length: n }, (_, i) => {
    const dt = new Date(Date.UTC(y, m - 1, d + i + 1));
    return {
      value: dt.toISOString().slice(0, 10),
      day: i === 0 ? 'Tomorrow' : dt.toLocaleDateString('en-IN', { weekday: 'short', timeZone: 'UTC' }),
      date: dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short', timeZone: 'UTC' }),
    };
  });
}

const chip =
  'relative flex min-h-11 cursor-pointer flex-col items-center justify-center rounded-md border border-line px-3 py-1.5 text-ui-sm text-ink hover:bg-neutral-50 has-[:checked]:border-primary has-[:checked]:bg-brand-50 has-[:checked]:text-primary has-[:focus-visible]:shadow-focus';
const input =
  'mt-1 block min-h-11 w-full rounded-md border border-line bg-white px-3 text-body text-ink placeholder:text-slate focus-visible:border-primary focus-visible:shadow-focus focus-visible:outline-none aria-[invalid=true]:border-crimson-600';

export function VisitEnquiry({ code, title, pageUrl }: { code: string; title: string; pageUrl: string }) {
  const [state, action, pending] = useActionState<EnquiryState, FormData>(submitEnquiry, { status: 'idle' });
  const [kind, setKind] = useState<Kind>('visit_request');
  const today = useSyncExternalStore(noop, istToday, () => null);
  const days = useMemo(() => (today ? nextDays(today) : []), [today]);

  useEffect(() => {
    if (state.status !== 'ok') return;
    const raw = document.cookie.split('; ').find((c) => c.startsWith(`${CONSENT_COOKIE}=`))?.split('=')[1];
    trackEvent(kind === 'visit_request' ? 'Schedule' : 'Lead', { listing: code }, decodeConsent(raw ? decodeURIComponent(raw) : null));
  }, [state.status, kind, code]);

  if (state.status === 'ok') {
    return (
      <div role="status" className="rounded-lg border border-line bg-brand-50 p-5" data-testid="enquiry-success">
        <p className="font-display text-h4 font-semibold text-ink">Request received</p>
        <p className="mt-1 text-body text-ink">{state.message}</p>
        {state.leadCode && <p className="mt-2 text-ui-sm text-slate">Your reference: {state.leadCode}</p>}
      </div>
    );
  }

  const err = state.fieldErrors ?? {};
  return (
    <form action={action} className="space-y-4" aria-describedby={state.status === 'error' && state.message ? 'enq-error' : undefined} noValidate>
      <input type="hidden" name="listingCode" value={code} />
      <input type="hidden" name="pageUrl" value={pageUrl} />
      <fieldset className="min-w-0">
        <legend className="sr-only">What would you like to do?</legend>
        <div className="grid grid-cols-3 gap-2">
          {KINDS.map((k) => (
            <label key={k.id} className={chip}>
              <input type="radio" name="kind" value={k.id} checked={kind === k.id} onChange={() => setKind(k.id)} className="sr-only" />
              <span className="text-center font-semibold">{k.label}</span>
            </label>
          ))}
        </div>
      </fieldset>

      {kind === 'visit_request' && (
        <>
          <fieldset className="min-w-0">
            <legend className="text-ui-sm font-semibold text-ink">Pick a day</legend>
            {days.length > 0 ? (
              <div className="mt-2 flex gap-2 overflow-x-auto pb-1">
                {days.map((d, i) => (
                  <label key={d.value} className={`${chip} min-w-[4.5rem] shrink-0`}>
                    <input type="radio" name="slotDate" value={d.value} defaultChecked={i === 0} className="sr-only" />
                    <span className="font-semibold">{d.day}</span>
                    <span className="text-caption">{d.date}</span>
                  </label>
                ))}
              </div>
            ) : (
              <input type="date" name="slotDate" className={input} aria-label="Visit date" required />
            )}
            {err.slotDate && <p className="mt-1 text-ui-sm text-crimson-700">{err.slotDate}</p>}
          </fieldset>
          <fieldset className="min-w-0">
            <legend className="text-ui-sm font-semibold text-ink">Pick a time</legend>
            <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-4">
              {SLOTS.map((s, i) => (
                <label key={s.id} className={chip}>
                  <input type="radio" name="slot" value={s.id} defaultChecked={i === 0} className="sr-only" />
                  <span className="font-semibold">{s.label}</span>
                  <span className="text-caption">{s.hint}</span>
                </label>
              ))}
              <label className={chip}>
                <input type="radio" name="slot" value="custom" className="sr-only" />
                <span className="font-semibold">Request a time</span>
                <span className="text-caption">Tell us below</span>
              </label>
            </div>
          </fieldset>
        </>
      )}

      <div className="grid gap-3 sm:grid-cols-2">
        <label className="block text-ui-sm font-semibold text-ink">
          Name
          <input name="name" autoComplete="name" required defaultValue={state.values?.name} aria-invalid={Boolean(err.name)} className={input} />
          {err.name && <span className="mt-1 block font-normal text-crimson-700">{err.name}</span>}
        </label>
        <label className="block text-ui-sm font-semibold text-ink">
          Mobile number
          <span className="mt-1 flex">
            <span className="inline-flex min-h-11 items-center rounded-l-md border border-r-0 border-line bg-neutral-50 px-3 font-normal text-slate">+91</span>
            <input
              name="phone"
              type="tel"
              inputMode="numeric"
              autoComplete="tel-national"
              required
              defaultValue={state.values?.phone}
              aria-invalid={Boolean(err.phone)}
              className={`${input} mt-0 rounded-l-none`}
            />
          </span>
          {err.phone && <span className="mt-1 block font-normal text-crimson-700">{err.phone}</span>}
        </label>
      </div>
      <label className="block text-ui-sm font-semibold text-ink">
        Email <span className="font-normal text-slate">(optional)</span>
        <input name="email" type="email" autoComplete="email" defaultValue={state.values?.email} aria-invalid={Boolean(err.email)} className={input} />
        {err.email && <span className="mt-1 block font-normal text-crimson-700">{err.email}</span>}
      </label>
      <label className="block text-ui-sm font-semibold text-ink">
        Message <span className="font-normal text-slate">(optional)</span>
        <textarea
          name="message"
          rows={3}
          defaultValue={state.values?.message ?? (kind === 'enquiry' ? `I am interested in ${title} (${code}).` : '')}
          className={`${input} py-2`}
        />
      </label>
      {/* Honeypot: hidden from people and assistive tech. */}
      <div aria-hidden className="absolute -left-[9999px] h-px w-px overflow-hidden">
        <label>
          Company website
          <input name="company_website" tabIndex={-1} autoComplete="off" />
        </label>
      </div>
      <label className="flex items-start gap-2 text-ui-sm text-ink">
        <input type="checkbox" name="consent" required className="mt-0.5 size-5 shrink-0 accent-primary" aria-invalid={Boolean(err.consent)} />
        <span>
          I agree that Pranjal Properties may contact me about this enquiry by call, WhatsApp, SMS or email, and process my details for that purpose.{' '}
          <Link href="/legal/privacy" prefetch={false} className="text-primary underline">Privacy notice</Link>
        </span>
      </label>
      {err.consent && <p className="text-ui-sm text-crimson-700">{err.consent}</p>}
      <label className="flex items-start gap-2 text-ui-sm text-ink">
        <input type="checkbox" name="marketing" className="mt-0.5 size-5 shrink-0 accent-primary" />
        <span>Send me matching properties and updates on WhatsApp or email. I can opt out any time.</span>
      </label>
      {state.status === 'error' && state.message && (
        <p id="enq-error" role="alert" className="text-ui-sm font-semibold text-crimson-700">
          {state.message}
        </p>
      )}
      <button
        type="submit"
        disabled={pending}
        className="inline-flex min-h-12 w-full items-center justify-center rounded-md bg-primary px-5 text-body font-semibold text-white hover:bg-brand-700 focus-visible:shadow-focus focus-visible:outline-none disabled:opacity-70"
      >
        {pending ? 'Sending' : kind === 'visit_request' ? 'Request this visit' : kind === 'callback' ? 'Request a call back' : 'Send enquiry'}
      </button>
    </form>
  );
}
