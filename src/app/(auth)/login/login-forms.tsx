'use client';

import { useActionState, useState } from 'react';
import { passwordSignIn, requestMagicLink, startOtp, verifyOtp, type LoginState } from './actions';

type Tab = 'password' | 'magic' | 'otp';

const input =
  'block w-full rounded-lg border border-[#E6E9EE] bg-white px-3 py-2.5 text-[15px] text-[#0E1726] outline-none focus-visible:border-[#015DA1] focus-visible:ring-2 focus-visible:ring-[#015DA1]/30';
const primary =
  'inline-flex min-h-11 w-full items-center justify-center rounded-lg bg-[#015DA1] px-4 text-[15px] font-semibold text-white hover:bg-[#014A80] disabled:opacity-60 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#015DA1]';
const label = 'mb-1.5 block text-sm font-medium text-[#0E1726]';

function Message({ state }: { state: LoginState }) {
  if (state.error) return <p role="alert" className="rounded-lg bg-[#FDECEC] px-3 py-2 text-sm text-[#C42F2F]">{state.error}</p>;
  if (state.info) return <p role="status" className="rounded-lg bg-[#EAF3FA] px-3 py-2 text-sm text-[#014A80]">{state.info}</p>;
  return null;
}

export function LoginForms({ next, initialError }: { next: string; initialError?: string }) {
  const [tab, setTab] = useState<Tab>('password');
  const [pwState, pwAction, pwPending] = useActionState(passwordSignIn, initialError ? { error: initialError } : {});
  const [mlState, mlAction, mlPending] = useActionState(requestMagicLink, {});
  const [otpState, otpStartAction, otpStartPending] = useActionState(startOtp, {});
  const [otpVerifyState, otpVerifyAction, otpVerifyPending] = useActionState(verifyOtp, {});
  const otpPhone = otpVerifyState.otpPhone ?? otpState.otpPhone;

  const tabs: { id: Tab; label: string }[] = [
    { id: 'password', label: 'Password' },
    { id: 'magic', label: 'Email link' },
    { id: 'otp', label: 'Phone OTP' },
  ];

  return (
    <div className="space-y-5">
      <div role="tablist" aria-label="Sign-in method" className="grid grid-cols-3 gap-1 rounded-lg bg-[#F7F8FA] p-1">
        {tabs.map((t) => (
          <button
            key={t.id}
            role="tab"
            type="button"
            aria-selected={tab === t.id}
            onClick={() => setTab(t.id)}
            className={`min-h-10 rounded-md text-sm font-medium ${tab === t.id ? 'bg-white text-[#015DA1] shadow-sm' : 'text-[#5B6675] hover:text-[#0E1726]'}`}
          >
            {t.label}
          </button>
        ))}
      </div>

      {tab === 'password' && (
        <form action={pwAction} className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <div>
            <label htmlFor="email" className={label}>Work email</label>
            <input id="email" name="email" type="email" autoComplete="username" required defaultValue={pwState.email} key={pwState.email ?? ''} className={input} />
          </div>
          <div>
            <label htmlFor="password" className={label}>Password</label>
            <input id="password" name="password" type="password" autoComplete="current-password" required className={input} />
          </div>
          <Message state={pwState} />
          <button type="submit" disabled={pwPending} className={primary}>{pwPending ? 'Signing in…' : 'Sign in'}</button>
        </form>
      )}

      {tab === 'magic' && (
        <form action={mlAction} className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <div>
            <label htmlFor="ml-email" className={label}>Work email</label>
            <input id="ml-email" name="email" type="email" autoComplete="username" required defaultValue={mlState.email} key={mlState.email ?? ''} className={input} />
          </div>
          <Message state={mlState} />
          {mlState.magicLink && (
            <a href={mlState.magicLink} className="flex min-h-11 items-center justify-center rounded-lg border border-dashed border-[#D98B00] bg-[#FFF7E6] px-4 text-sm font-semibold text-[#8F5B00]">
              Dev only: open magic link
            </a>
          )}
          <button type="submit" disabled={mlPending} className={primary}>{mlPending ? 'Sending…' : 'Email me a sign-in link'}</button>
        </form>
      )}

      {tab === 'otp' && !otpPhone && (
        <form action={otpStartAction} className="space-y-4">
          <div>
            <label htmlFor="phone" className={label}>Mobile number</label>
            <input id="phone" name="phone" type="tel" inputMode="tel" autoComplete="tel" placeholder="+91 90000 00001" required className={input} />
          </div>
          <Message state={otpState} />
          <button type="submit" disabled={otpStartPending} className={primary}>{otpStartPending ? 'Sending…' : 'Send code'}</button>
        </form>
      )}

      {tab === 'otp' && otpPhone && (
        <form action={otpVerifyAction} className="space-y-4">
          <input type="hidden" name="next" value={next} />
          <input type="hidden" name="phone" value={otpPhone} />
          <div>
            <label htmlFor="code" className={label}>6-digit code sent to {otpPhone}</label>
            <input id="code" name="code" inputMode="numeric" autoComplete="one-time-code" pattern="\d{6}" maxLength={6} required className={`${input} tracking-[0.4em] tabular-nums`} />
          </div>
          {(otpVerifyState.devCode ?? otpState.devCode) && (
            <p className="rounded-lg border border-dashed border-[#D98B00] bg-[#FFF7E6] px-3 py-2 text-sm text-[#8F5B00]">
              Dev only: your code is <strong className="tabular-nums">{otpVerifyState.devCode ?? otpState.devCode}</strong> (also in the server log)
            </p>
          )}
          <Message state={otpVerifyState.error ? otpVerifyState : otpState} />
          <button type="submit" disabled={otpVerifyPending} className={primary}>{otpVerifyPending ? 'Checking…' : 'Verify and sign in'}</button>
        </form>
      )}

      <div className="relative py-1 text-center text-xs text-[#5B6675]">
        <span className="bg-white px-2">or</span>
      </div>
      <button
        type="button"
        disabled
        title="Available when connected"
        aria-describedby="google-hint"
        className="inline-flex min-h-11 w-full cursor-not-allowed items-center justify-center gap-2 rounded-lg border border-[#E6E9EE] bg-white px-4 text-[15px] font-medium text-[#5B6675]"
      >
        Continue with Google
      </button>
      <p id="google-hint" className="text-center text-xs text-[#5B6675]">Google sign-in is available when connected</p>
    </div>
  );
}
