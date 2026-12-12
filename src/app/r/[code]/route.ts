// Referral link: /r/PRIYA-K7QM sends the friend to the home page with referral UTMs, so the enquiry is
// attributed to referrals and the code rides along in utm_content for the team to link.
import { NextResponse, type NextRequest } from 'next/server';
import { isReferralCode } from '@/modules/referrals/code';

export async function GET(req: NextRequest, ctx: { params: Promise<{ code: string }> }) {
  const { code } = await ctx.params;
  const c = code.toUpperCase();
  const url = new URL('/', req.nextUrl.origin);
  if (isReferralCode(c)) {
    url.searchParams.set('utm_source', 'referral');
    url.searchParams.set('utm_medium', 'referral');
    url.searchParams.set('utm_campaign', 'client-referral');
    url.searchParams.set('utm_content', c);
  }
  return NextResponse.redirect(url, 302);
}
