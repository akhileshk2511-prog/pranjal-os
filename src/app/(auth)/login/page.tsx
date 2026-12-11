import type { Metadata } from 'next';
import Image from 'next/image';
import { Suspense } from 'react';
import { DEMO_USERS } from '@/db/seed/core';
import { ROLE_META } from '@/lib/rbac/matrix';
import { demoSignIn } from './actions';
import { LoginForms } from './login-forms';

export const metadata: Metadata = { title: 'Sign in', robots: { index: false, follow: false } };

const ERRORS: Record<string, string> = {
  link: 'That sign-in link has expired or was already used. Please request a new one.',
  demo: 'That demo account is not available. Run pnpm db:seed and try again.',
};

async function LoginPanel({ searchParams }: { searchParams: Promise<Record<string, string | string[] | undefined>> }) {
  const sp = await searchParams;
  const rawNext = typeof sp.next === 'string' ? sp.next : '/app';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/app';
  const errorKey = typeof sp.error === 'string' ? sp.error : undefined;
  const isDev = process.env.NODE_ENV !== 'production';

  return (
    <>
      <LoginForms next={next} {...(errorKey && ERRORS[errorKey] ? { initialError: ERRORS[errorKey] } : {})} />
      {isDev && (
        <section aria-labelledby="demo-heading" className="mt-8 rounded-xl border border-dashed border-[#D98B00] bg-[#FFFBF2] p-4">
          <h2 id="demo-heading" className="text-sm font-semibold text-[#8F5B00]">Demo accounts (development only)</h2>
          <p className="mt-1 text-xs text-[#5B6675]">One click signs you in. Password for all: see SEED_DEMO_PASSWORD in .env.</p>
          <ul className="mt-3 grid gap-2 sm:grid-cols-2">
            {DEMO_USERS.map((u) => (
              <li key={u.email}>
                <form action={demoSignIn}>
                  <input type="hidden" name="email" value={u.email} />
                  <input type="hidden" name="next" value={next} />
                  <button
                    type="submit"
                    data-testid={`demo-${u.key}`}
                    className="flex min-h-11 w-full flex-col items-start rounded-lg border border-[#E6E9EE] bg-white px-3 py-2 text-left hover:border-[#015DA1] focus-visible:outline-2 focus-visible:outline-[#015DA1]"
                  >
                    <span className="text-sm font-medium text-[#0E1726]">{u.fullName}</span>
                    <span className="text-xs text-[#5B6675]">{ROLE_META[u.role].name}</span>
                  </button>
                </form>
              </li>
            ))}
          </ul>
        </section>
      )}
    </>
  );
}

export default function LoginPage({ searchParams }: PageProps<'/login'>) {
  return (
    <main className="flex min-h-dvh items-start justify-center bg-[#F7F8FA] px-4 py-10 sm:items-center">
      <div className="w-full max-w-md rounded-2xl border border-[#E6E9EE] bg-white p-6 shadow-sm sm:p-8">
        <Image
          src="/brand/PranjalProperties_logo_full.png"
          alt="Pranjal Properties"
          width={2172}
          height={724}
          preload
          className="mx-auto h-auto w-48"
        />
        <h1 className="mt-6 text-center text-xl font-bold text-[#0E1726]">Sign in to Pranjal OS</h1>
        <p className="mt-1 text-center text-sm text-[#5B6675]">For the Pranjal Properties team</p>
        <div className="mt-6">
          <Suspense fallback={<div className="h-72 animate-pulse rounded-lg bg-[#F7F8FA]" aria-hidden />}>
            <LoginPanel searchParams={searchParams} />
          </Suspense>
        </div>
      </div>
    </main>
  );
}
