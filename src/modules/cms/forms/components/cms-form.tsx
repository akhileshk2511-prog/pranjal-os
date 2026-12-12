'use client';
// Public form island for builder pages. Posts without JavaScript too (server action progressive enhancement).
import * as React from 'react';
import Link from 'next/link';
import { submitCmsForm, type CmsFormState } from '../submit';
import type { FormField, PublicForm } from '../schema';

const input = 'h-11 w-full rounded-lg border border-line bg-white px-3 text-ink outline-none focus:ring-2 focus:ring-brand-600';

function autoComplete(f: FormField): string | undefined {
  if (f.mapTo === 'name') return 'name';
  if (f.type === 'phone') return 'tel';
  if (f.type === 'email') return 'email';
  return undefined;
}

export function CmsForm({ form, pagePath, disabled }: { form: PublicForm; pagePath: string; disabled?: boolean }) {
  const [state, formAction, pending] = React.useActionState(submitCmsForm, { status: 'idle' } as CmsFormState);
  const uid = React.useId();
  const err = state.errors ?? {};

  if (state.status === 'ok') {
    return (
      <div role="status" className="rounded-2xl border border-success/40 bg-success/10 p-5 text-ink" data-testid="cms-form-ok">
        <p className="font-semibold">{state.message}</p>
      </div>
    );
  }

  return (
    <form action={formAction} noValidate className="space-y-4" data-testid={`cms-form-${form.key}`}>
      <input type="hidden" name="formKey" value={form.key} />
      <input type="hidden" name="pagePath" value={pagePath} />
      <div aria-hidden className="hidden">
        <label>Company website<input name="company_website" tabIndex={-1} autoComplete="off" /></label>
      </div>
      <div className="grid gap-4 sm:grid-cols-2">
        {form.fields.map((f) => {
          const id = `${uid}-${f.name}`;
          const e = err[f.name];
          const common = {
            id,
            name: f.name,
            required: f.required,
            'aria-invalid': !!e,
            'aria-describedby': e ? `${id}-e` : undefined,
            defaultValue: state.values?.[f.name],
          };
          const wide = f.type === 'textarea' || f.type === 'checkbox';
          if (f.type === 'checkbox') {
            return (
              <div key={f.name} className="sm:col-span-2">
                <label className="flex items-start gap-2 text-ui-sm text-ink">
                  <input type="checkbox" name={f.name} required={f.required} className="mt-1 size-4 accent-brand-600" aria-invalid={!!e} />
                  <span>{f.label}</span>
                </label>
                {e ? <p id={`${id}-e`} className="text-ui-sm text-danger">{e}</p> : null}
              </div>
            );
          }
          return (
            <div key={f.name} className={`flex flex-col gap-1 ${wide ? 'sm:col-span-2' : ''}`}>
              <label htmlFor={id} className="text-ui-sm font-medium text-ink">
                {f.label}
                {f.required ? null : <span className="font-normal text-slate"> (optional)</span>}
              </label>
              {f.type === 'textarea' ? (
                <textarea {...common} rows={3} className="w-full rounded-lg border border-line bg-white px-3 py-2 text-ink outline-none focus:ring-2 focus:ring-brand-600" />
              ) : f.type === 'select' ? (
                <select {...common} className={input}>
                  <option value="">Choose</option>
                  {(f.options ?? []).map((o) => <option key={o} value={o}>{o}</option>)}
                </select>
              ) : (
                <input
                  {...common}
                  type={f.type === 'phone' ? 'tel' : f.type === 'email' ? 'email' : f.type === 'date' ? 'date' : 'text'}
                  inputMode={f.type === 'phone' ? 'tel' : undefined}
                  autoComplete={autoComplete(f)}
                  className={input}
                />
              )}
              {e ? <p id={`${id}-e`} className="text-ui-sm text-danger">{e}</p> : null}
            </div>
          );
        })}
      </div>
      <div className="space-y-1 text-ui-sm text-slate">
        <label className="flex items-start gap-2">
          <input type="checkbox" name="consent" required className="mt-1 size-4 accent-brand-600" aria-invalid={!!err.consent} />
          <span>{form.consentText} See our <Link className="underline" href="/legal/privacy" prefetch={false}>privacy notice</Link>.</span>
        </label>
        {err.consent ? <p className="text-danger">{err.consent}</p> : null}
      </div>
      {state.status === 'error' && state.message ? <p role="alert" className="text-ui-sm text-danger">{state.message}</p> : null}
      <button type="submit" disabled={pending || disabled} className="inline-flex h-12 w-full items-center justify-center rounded-xl bg-brand-600 px-6 font-semibold text-white hover:bg-brand-700 disabled:opacity-60 sm:w-auto">
        {pending ? 'Sending' : 'Send'}
      </button>
    </form>
  );
}
