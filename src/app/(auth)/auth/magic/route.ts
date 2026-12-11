import { NextResponse, type NextRequest } from 'next/server';
import { authAdapter } from '@/integrations/auth';
import { SESSION_COOKIE } from '@/lib/auth/constants';

export async function GET(request: NextRequest) {
  const token = request.nextUrl.searchParams.get('token') ?? '';
  const rawNext = request.nextUrl.searchParams.get('next') ?? '/app';
  const next = rawNext.startsWith('/') && !rawNext.startsWith('//') ? rawNext : '/app';
  const fwd = request.headers.get('x-forwarded-for');
  const res = await authAdapter().consumeMagicLink(token, {
    ip: fwd ? fwd.split(',')[0]!.trim() : null,
    userAgent: request.headers.get('user-agent'),
  });
  if (!res.ok) return NextResponse.redirect(new URL('/login?error=link', request.url));
  const response = NextResponse.redirect(new URL(next, request.url));
  response.cookies.set(SESSION_COOKIE, res.value.token, {
    httpOnly: true,
    secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax',
    path: '/',
    expires: res.value.expiresAt,
  });
  return response;
}
